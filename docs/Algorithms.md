# Algorithms.md

> **Proyecto:** 4adra  
> **Versión:** 1.0  
> **Estado:** Draft

## Objetivo

Especifica los algoritmos financieros oficiales. Una misma entrada debe dar exactamente la misma salida en cualquier implementación.

## Principios numéricos

- Algoritmos determinísticos, reproducibles, auditables e independientes de la plataforma.
- Nunca usar `float`/`double` para dinero. Usar `Decimal.js` o equivalente de precisión arbitraria en TypeScript.
- Mantener precisión máxima internamente. Solo redondear al presentar; si es inevitable, usar **Round Half Even**. Cada perfil puede declarar su estrategia de redondeo y su versión se guarda en el gasto.
- La unidad mínima de redondeo y de residuo depende de `decimalPlaces` de la `Currency` usada (ver `docs/domain/Currency.md`); no asumir siempre dos decimales, ya que cada moneda soportada declara su propia precisión.

## Balance

```text
Balance = TotalPagado - TotalConsumido + TotalEnviado - TotalRecibido
Σ Balance = 0
```

Saldo positivo recibe; negativo paga. El recálculo parte de cero, recorre gastos activos y splits, acumula pagado y consumido, y aplica liquidaciones confirmadas. Hoy el resultado se devuelve sin guardarse (ADR-020).

```text
Balances = 0 -> gastos/splits -> pagado y consumido -> liquidaciones -> balances
```

Ejecutarlo varias veces no altera el resultado: es idempotente.

## Recálculo y concurrencia

> **Estado actual (ADR-020):** el balance se calcula en cada consulta desde los gastos activos y sus repartos. No hay tabla `balances`, marca `BalanceDirty` ni recálculo; lo descrito abajo sobre la proyección queda diferido.

La siguiente consulta refleja las mutaciones financieras aplicadas. `calculatedAt` corresponde a esa consulta e `isDirty` es siempre `false` (ADR-020).

- Un recálculo administrativo (`POST /groups/{groupId}/balances/recalculate`) es idempotente: si ya hay uno en curso, responde `409 BALANCE_RECALCULATION_IN_PROGRESS` o reutiliza la operación existente mediante `Idempotency-Key`, según `docs/api/Balances.md`.
- Las sugerencias de liquidación (`GET /groups/{groupId}/settlement-suggestions`) usan el balance calculado en la misma consulta (ADR-020).
- Si el recálculo falla, se conserva o restaura la última proyección conocida y se registra el incidente; no se acepta una edición manual del balance como corrección.

## Estrategias de reparto

### Equal Split

`monto / participantes`. Para 120 entre 4: 30 para cada uno.

### Residuales

Se asignan de forma determinista: ordenar participantes por `UserId` ascendente y distribuir las unidades mínimas de moneda restantes en ese orden. Para 100.00 USD entre 3: 33.34, 33.33 y 33.33 según ese orden; en COP, que no tiene decimales, 100 entre 3 da 34, 33 y 33. La suma siempre debe coincidir exactamente con el monto. El orden de `UserId` es por código (comparación de texto), no por idioma.

### Percentage Split

`monto * porcentaje / 100`; validar que la suma sea 100 %. Cada parte se redondea con HALF_EVEN a la unidad mínima de la moneda; si la suma no cierra, se suma o resta una unidad por participante en orden ascendente de `UserId`, sin dejar partes negativas. Los porcentajes admiten hasta dos decimales. Ejemplo: 100 COP con 33.33, 33.33 y 33.34 da 34, 33 y 33.

Ejemplo (`docs/examples/Expense.json`): Hotel de 500.00 USD con 50 % para cada uno de dos participantes produce 250.00 y 250.00. Un porcentaje individual negativo o una suma distinta de 100 se rechaza con `INVALID_SPLIT`.

### Exact Amount Split

Cada participante indica su importe; validar `Σ importes = total` en la precisión de la moneda.

Ejemplo: gasto de 90.00 con importes 40.00 y 50.00 es válido. 40.00 y 45.00 se rechaza (`Σ importes ≠ total`) con `INVALID_SPLIT`.

### Shares Split

Cada participante aporta un número entero, positivo y seguro de partes (`shares`). Su importe es `monto * shares / Σ shares`, calculado con enteros de precisión arbitraria y redondeado de forma independiente con HALF_EVEN a la unidad mínima de la moneda.

Si la suma queda por debajo del total, se suma una unidad mínima por participante en orden ascendente de `UserId` hasta cerrar el total. Si queda por encima, se resta una unidad mínima en ese mismo orden y se saltan los importes en cero para que ninguna parte quede negativa.

Ejemplos, con importes en orden ascendente de `UserId`:

- USD 100.00 con 1 y 2 partes → 33.33 y 66.67.
- COP 100 con tres partes iguales → 34, 33 y 33.
- USD 1.00 con seis partes iguales → 0.16, 0.16, 0.17, 0.17, 0.17 y 0.17.
- COP 5 con dos partes iguales → 3 y 2.

### Custom Split

> Disponible desde Roadmap Fase 2 (motor configurable), no en el MVP de Fase 1. En la PWA se llama "Combinado".

Combina importes fijos y porcentajes. Cada participante trae **o** un importe fijo (`amount`) **o** un porcentaje (`percentage`), nunca los dos ni ninguno. Con el perfil `default` v1 la base de los porcentajes es el saldo que queda tras los fijos.

Pasos, en este orden:

1. **Fijos.** Cada `amount` es positivo y tiene los decimales de la moneda. `F` es la suma de los fijos. Si `F` supera el total, se rechaza con `INVALID_SPLIT`.
2. **Saldo.** `S = total - F`.
3. **Sin porcentajes.** `S` debe ser exactamente cero (los fijos suman el total). Es equivalente a `EXACT_AMOUNT`, pero el tipo queda en `CUSTOM`.
4. **Con porcentajes.** `S` debe ser mayor que cero. Los porcentajes son mayores que cero, de hasta dos decimales, y suman 100. Cada parte es `S * porcentaje / 100`, redondeada con HALF_EVEN a la unidad mínima; la diferencia se ajusta de a una unidad por `UserId` ascendente, sin dejar partes negativas (el mismo cálculo de Percentage Split, aplicado a `S`).
5. **Resultado.** Las partes, ordenadas por `UserId` ascendente, suman exactamente el total.

Se guarda como `PERCENTAGE`: el porcentaje queda solo en quienes lo tienen y su ausencia marca la parte como fija. No cambia el perfil de cálculo (`default` v1).

Ejemplos (importes en orden ascendente de `UserId`):

- COP 200.000 con un fijo de 50.000 para A y 50 % para B y 50 % para C → 50.000, 75.000 y 75.000.
- COP 101 con un fijo de 1 para A y 33,33 %, 33,33 % y 33,34 % para B, C y D → 1, 34, 33 y 33. El saldo es 100, cada parte redondea a 33 y el residuo de una unidad va a B.
- COP 100 solo con fijos de 40 y 60 → 40 y 60. Con fijos de 40 y 50 se rechaza: no suman el total.

Se rechaza con `INVALID_SPLIT`: un fijo o un porcentaje que no es positivo, un participante con ambos datos o con ninguno, participantes repetidos, fijos que superan el total, fijos que no suman el total cuando no hay porcentajes, saldo cero cuando hay porcentajes y porcentajes que no suman 100.

## Moneda

Cada gasto almacena moneda original, monto original, tasa congelada y monto convertido a la moneda del grupo. Ejemplo: 100 USD con tasa 4,100 COP = 410,000 COP. Nunca actualizar gastos históricos con una tasa reciente.

## Motor de algoritmos configurable

`CalculationEngine` resuelve estrategias registradas por un `CalculationProfile` versionado:

```text
CalculationEngine
├── SplitStrategy: Equal, ExactAmount, Percentage, Shares, Custom
├── BalanceStrategy: Classic, CashFlow, Historical
├── SettlementStrategy: Greedy, MinimumTransactions, MinimumMoneyMoved, PriorityBased, RoundRobin
├── CurrencyStrategy: HistoricRate, DailyRate, ManualRate, AverageRate
├── RoundingStrategy: HalfEven, HalfUp, AlwaysUp, AlwaysDown, None
└── ValidationStrategy: valida entradas antes de ejecutar el resto del motor
```

La estrategia se selecciona desde el perfil del grupo. Toda estrategia debe declarar identificador y versión, ser pura e idempotente. Las nuevas estrategias se registran sin cambiar a las existentes. El cálculo de un gasto usa la versión histórica guardada en él.

`ValidationStrategy` se ejecuta antes que cualquier otra estrategia y rechaza la operación completa si falla, sin persistir cambios parciales. Cubre, como mínimo: totales de split (`INVALID_SPLIT`), porcentajes o shares no positivos, participantes o pagador fuera del grupo o inactivos (`MEMBER_NOT_ACTIVE`), moneda o tasa no admitida (`CURRENCY_MISMATCH`), y para liquidaciones, origen igual a destino (`SELF_SETTLEMENT`), importe no positivo (`INVALID_SETTLEMENT_AMOUNT`) e importe superior a la deuda vigente (`SETTLEMENT_AMOUNT_EXCEEDS_DEBT`); ver `docs/ApiSpecification.md`, `docs/api/Expenses.md` y `docs/api/Settlements.md` para el catálogo completo de errores.

`docs/DatabaseSchema.md` persiste en `calculationProfiles/{id}` los nombres de las estrategias `split`, `settlement`, `rounding`, `currency` y `balance` de cada versión publicada; si `ValidationStrategy` llega a variar entre perfiles, su identificador y versión deben añadirse ahí para mantener la misma trazabilidad histórica que el resto del motor.

**Pendiente de especificar:** este documento define en detalle únicamente la variante por defecto de cada estrategia (`Equal`/`ExactAmount`/`Percentage`/`Shares`/`Custom` para split, esta última con la base de los porcentajes fija en el saldo tras los fijos, `Classic` para balance —ver `docs/domain/Balance.md`—, `MinimumTransactions` para settlement, `HistoricRate` para moneda y `HalfEven` para redondeo). `CashFlow` y `Historical` (balance) y `DailyRate`, `ManualRate` y `AverageRate` (moneda) solo están nombradas, sin contrato (entradas, casos límite, pruebas doradas). Las settlement alternas (`Greedy`, `MinimumMoneyMoved`, `PriorityBased`, `RoundRobin`, en "Otras estrategias") tienen una descripción breve pero tampoco un contrato completo como `MinimumTransactions`. Conforme a `DevelopmentGuide.md`, ninguna debe implementarse sin definirse aquí primero.

## Optimización de liquidaciones

La estrategia por defecto es `MinimumTransactions` mediante una variante greedy determinista:

1. Separar balances en acreedores (> 0) y deudores (< 0).
2. Ordenar acreedores por saldo descendente y `UserId` ascendente; ordenar deudores por deuda absoluta descendente y `UserId` ascendente.
3. Tomar el primer acreedor y deudor, transferir `min(acreencia, deuda)`.
4. Actualizar y retirar los que lleguen a cero.
5. Devolver los saldos restantes a sus listas y repetir desde el paso 2 hasta que no existan deudas.

Ejemplo: Ana +300, Juan -100, Pedro -200 produce Pedro → Ana 200 y luego Juan → Ana 100. Se reordenan las listas de acreedores y deudores en cada paso, con un coste de `O(n² log n)` en el peor caso.

Nunca producir ciclos evitables (`A -> B`, `B -> C`, `C -> A`). La estrategia debe devolver sugerencias; registrar/confirmar una liquidación es una operación separada.

### Otras estrategias

- `Greedy`: liquidación rápida basada en mayor deudor y acreedor.
- `MinimumTransactions`: objetivo predeterminado de menor número de transferencias, con desempates deterministas.
- `MinimumMoneyMoved`: prioriza reducir el dinero total movido cuando el modelo lo permita.
- `PriorityBased`: respeta un orden configurado de miembros.
- `RoundRobin`: distribuye transferencias de manera rotativa cuando el grupo lo prefiera.

Si una estrategia tiene requisitos adicionales, debe validarlos antes de ejecutarse y documentarlos en su perfil.

### Confirmación y deuda vigente

Una sugerencia del optimizador no persiste nada; solo al crear una `Settlement` (`PENDING`) y confirmarla se afecta el balance. La confirmación revalida, dentro de la misma operación consistente, que la deuda aplicable sigue vigente: si el saldo cambió entre la creación y la confirmación y el importe ya no es válido, se responde `409 SETTLEMENT_AMOUNT_EXCEEDS_DEBT` y el cliente debe consultar balances antes de reintentar (`docs/api/Settlements.md`). Registrar y confirmar validan el importe contra la deuda y el saldo a favor vigentes, ambos en la moneda base del grupo.

Registrar y confirmar son operaciones idempotentes y auditables. Una liquidación `CONFIRMED` es inmutable.

## Validaciones globales y casos límite

Siempre: `Σ Pagado = Σ Consumido` y `Σ Balance = 0` en moneda base del grupo. No permitir importes no positivos, pago a sí mismo ni liquidación superior a deuda.

- Grupo vacío o un participante: balances cero.
- Gasto consumido solo por su pagador: no crea deuda.
- Gasto eliminado: no se borra físicamente y se excluye del cálculo.
- Los pagos parciales y completos aportan al saldo una vez confirmados.
- El cálculo lee los gastos activos con sus repartos y aplica los totales de pagos confirmados en la misma moneda.

## Complejidad y pruebas

| Algoritmo | Complejidad |
|---|---|
| Repartos Equal/Percentage/Exact/Shares/Custom | O(n) |
| Conversión de moneda (por gasto) | O(1) |
| Recalcular balances | O(g + s + l) |
| Optimización de deudas | O(n² log n) |

Donde `n` es el número de participantes del reparto y `g`, `s`, `l` son gastos, splits y liquidaciones activos del grupo, respectivamente.

Cada algoritmo requiere 100 % de cobertura con casos normales, extremos, monedas múltiples, decimales, importes altos, uno o miles de participantes, eliminados, liquidaciones parciales/completas, residuales y desempates deterministas.

## Referencias cruzadas

- `docs/domain/Money.md`, `docs/domain/Currency.md` — value objects `Money`, `Currency` y `ExchangeRate` que sustentan estos algoritmos.
- `docs/domain/Balance.md`, `docs/domain/Settlement.md`, `docs/domain/Expense.md` — invariantes y ciclo de vida de las entidades que el motor calcula.
- `docs/domain/Events.md` — eventos emitidos por cada recálculo, reparto o liquidación.
- `docs/api/Expenses.md`, `docs/api/Balances.md`, `docs/api/Settlements.md` — contrato HTTP, códigos de error y ejemplos de payload asociados a estos cálculos.
- `docs/examples/Expense.json`, `docs/examples/Settlement.json` — payloads de referencia usados en los ejemplos numéricos de este documento.
