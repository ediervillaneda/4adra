# Fase 2 — Motor configurable y operación robusta

> Checklist operativo de `docs/Roadmap.md` Fase 2.

## Objetivo

Diferenciar el producto con cálculos extensibles y reproducibles: `CalculationEngine` completo, `CalculationProfile` versionado por grupo, reparto `Custom`, estrategias adicionales de liquidación, redondeo determinista y multi-moneda con tasa congelada.

## Prerrequisitos

- [x] Fase 1 completa y en producción (o al menos en staging estable) — el motor configurable reemplaza estrategias fijas por versionadas sin alterar resultados históricos, lo que exige tener historial real que no se puede romper. — Fase 1 completa (76 de 76) y corriendo en producción. Falta el uso real de un par de semanas, que alimenta el backlog de esta fase.

## Checklist

### Especificación previa (obligatoria antes de programar, según `docs/DevelopmentGuide.md`)

- [ ] Documentar en `docs/Algorithms.md` el contrato completo (entradas, casos límite, pruebas doradas) de cada estrategia hoy solo nombrada. — Estado al 2026-12-21: el documento lo reconoce como "pendiente de especificar". `Custom` quedó completo (historia #5), las de liquidación una línea cada una, y las de balance y moneda solo el nombre:
  - [ ] `BalanceStrategy`: `CashFlow`, `Historical`.
  - [ ] `CurrencyStrategy`: `DailyRate`, `ManualRate`, `AverageRate`.
  - [ ] `SettlementStrategy`: `Greedy`, `MinimumMoneyMoved`, `PriorityBased`, `RoundRobin` (hoy solo tienen descripción breve).
  - [x] Reparto `Custom` (especificado en `docs/Algorithms.md` § Custom Split: orden, casos límite y ejemplos con redondeo).
- [ ] Si `ValidationStrategy` termina variando entre perfiles, añadir su nombre/versión al esquema de `calculationProfiles/{id}` en `docs/DatabaseSchema.md` (pendiente señalado en `docs/Algorithms.md`).
- [ ] Actualizar `docs/domain/Balance.md` y `docs/domain/Currency.md` si las nuevas estrategias cambian invariantes o propiedades.

### Dominio

- [ ] `CalculationEngine` como composición/registro de estrategias (no `if` dispersos), inyectado — nunca instanciado dentro de un caso de uso. — No existe. Hoy `BalanceStrategy` y `SettlementStrategy` son interfaces con una sola implementación (`Classic` y `MinimumTransactions`), inyectadas desde `compositionRoot.ts`. Los repartos (`Equal`, `ExactAmount`, `Percentage`, `Shares`) son clases sin interfaz común, elegidas con un `if` por `split.type` en `NewExpense`. La moneda y el redondeo no son estrategias.
- [ ] `CalculationProfile` versionado e inmutable una vez publicado (`docs/BusinessRules.md`, `docs/Algorithms.md`). — A medias: la base ya lo garantiza (migración `0006`, con triggers) y cada grupo y cada gasto guardan su id y versión. En el dominio solo hay `CalculationProfileRef` y la constante `default` v1: falta la entidad, publicar versiones y validarlas.
- [x] Reparto `Custom`: fijos → porcentajes sobre base restante → residuo determinista. — Hecho (historia #5): `POST`/`PATCH` de gastos aceptan `split.type = CUSTOM` con `amount` o `percentage` por participante, y la PWA lo ofrece como "Combinado". Sin migración.
- [ ] Pruebas doradas por estrategia: mismas entradas producen siempre la misma salida, incluso tras publicar una estrategia nueva. — Hay valores fijos para `EqualSplitStrategy` (marcadas como doradas), `ClassicBalanceStrategy` y `MinimumTransactionsStrategy`. Faltan las de reparto por montos, porcentajes y partes, y las de las estrategias nuevas.
- [ ] Prueba de reproducción histórica: activar un perfil nuevo en un grupo no altera el resultado de gastos ya creados (criterio de salida de Fase 2 en `docs/Roadmap.md`). — Sin hacer. Hay una base: una prueba comprueba que editar un gasto conserva su perfil, pero no existe cómo activar uno nuevo.

### PWA

- [ ] Construir las pantallas listadas en `docs/UISpecification.md` § "Fase 2 — Motor configurable" (perfil de cálculo del grupo, simulación de perfiles, paso `Custom` en crear/editar gasto). — En curso: la pestaña de reglas (un engranaje) muestra el perfil activo en solo lectura (historia #1), pero está oculta hasta la historia #3. Faltan activar un perfil, simular y `Custom`.

### Aplicación / API

- [ ] `PUT /groups/{groupId}/calculation-profile` completamente funcional con validación de perfil publicado y compatible. — No existe. Solo hay la lectura `GET /groups/{groupId}/calculation-profile` (historia #1).
- [ ] `GET /calculation-profiles` y `GET /calculation-profiles/{profileId}` sirviendo el catálogo real (no solo el `default-v1`). — No existen. La tabla solo tiene `default` v1. Sí existe `GET /groups/{groupId}/calculation-profile` (historia #1, solo lectura, sin fecha de activación) con `D1CalculationProfileRepository`.
- [ ] Simulaciones de perfil en `GET /groups/{groupId}/settlement-suggestions?profileId=...` sin persistir cambios (`docs/api/Balances.md`). — Existe `GET .../settlement-suggestions` con la estrategia fija, sin el parámetro `profileId`.
- [ ] Concurrencia: `If-Match`/transacciones para activar perfil y confirmar liquidaciones bajo carga concurrente. — La parte de liquidaciones ya está: confirmar exige `If-Match` y D1 revalida el balance en la misma escritura. Falta la de activar un perfil.

### Infraestructura y operación

- [x] Tabla `calculation_profiles` en D1 con PK `(id, version)` y trigger que impide modificar una versión publicada. — Migración `0006`: triggers contra `UPDATE` y `DELETE`, y el perfil `default` v1. Falta publicar versiones nuevas con perfiles reales.
- [ ] Monitoreo y alertas sobre fallos de recálculo, tiempos de `BalanceRecalculated` y uso de `POST /balances/recalculate`. — Hoy solo están activados los logs del Worker (`observability`), sin alertas. El punto necesita redefinirse: el balance se calcula en cada consulta (ADR-020) y `POST /balances/recalculate` está diferido, así que no hay un recálculo que monitorear.
- [ ] `RoundingStrategy` como estrategia intercambiable, con `HalfEven` por defecto. — Viene de la Fase 1: hoy el redondeo `HALF_EVEN` está dentro de `Money` y del reparto por porcentajes.
- [ ] `CurrencyConverter` con estrategia `HistoricRate` (tasa congelada por gasto). — Viene de la Fase 1: hoy `NewExpense` rechaza otra moneda que no sea la del grupo y `exchangeRate` es siempre `'1'`.
- [ ] Multi-moneda: al menos dos monedas soportadas end-to-end (por ejemplo USD/COP) con tasa congelada por gasto verificada en pruebas.

### Pruebas

- [ ] Golden tests por estrategia (split, balance, settlement, currency, rounding), compartidos entre backend y, si aplica, clientes (`docs/TestingGuide.md`).
- [ ] Estrategias/versiones no admitidas se rechazan explícitamente. — Hoy un `split.type` desconocido se rechaza por la validación del gasto. Falta rechazar un perfil o una versión no publicados, que aún no existe cómo elegir.
- [ ] Idempotencia de recálculos y comandos bajo estrategias nuevas. — El balance se calcula en cada consulta, así que es idempotente por construcción. Falta comprobarlo bajo estrategias nuevas, que no existen.

## Criterios de salida

- [ ] Activar un perfil nuevo no altera resultados históricos.
- [ ] Toda estrategia publicada es determinista, pura y documentada en `docs/Algorithms.md` antes de su implementación.

## Documentos relacionados

`docs/Roadmap.md` (Fase 2), `docs/Algorithms.md`, `docs/Architecture.md`, `docs/DomainModel.md`, `docs/DatabaseSchema.md`, `docs/domain/Balance.md`, `docs/domain/Currency.md`, `docs/TestingGuide.md`, `docs/Decisions.md` (ADR-005).
