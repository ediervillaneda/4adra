# Balances.md

> **Área:** API / Balances y sugerencias de liquidación  
> **Versión API:** v1

> **Estado actual (ADR-020):** el balance se calcula en cada consulta desde los gastos activos, sus repartos y los pagos confirmados. No hay tabla `balances`, marca `BalanceDirty` ni recálculo; lo descrito abajo sobre la proyección queda diferido.
> `POST .../balances/recalculate` queda diferido.

## Alcance

Los balances son una proyección regenerable, no una fuente editable de verdad. Se calculan exclusivamente a partir de gastos activos, sus repartos y liquidaciones confirmadas, usando la moneda base y reglas históricas aplicables del grupo.

## Consultar balances

```http
GET /api/v1/groups/{groupId}/balances
```

Todo miembro activo puede consultar, también ReadOnly y en un grupo archivado. `members` trae a todos los miembros activos y a quien ya no lo es pero aparece en un gasto activo o un pago confirmado (la PWA muestra a exmiembros con saldo o pagos), por `userId` ascendente. `totalExpenses` es la suma de los gastos activos del grupo; los eliminados y los pagos no cuentan. Respuesta `200`:

```json
{
  "data": {
    "groupId": "grp_123",
    "currency": "USD",
    "calculatedAt": "2027-06-14T15:12:00Z",
    "isDirty": false,
    "totalExpenses": "500.00",
    "members": [
      {
        "userId": "usr_ana",
        "paid": "500.00",
        "consumed": "250.00",
        "sent": "0.00",
        "received": "100.00",
        "balance": "150.00"
      },
      {
        "userId": "usr_juan",
        "paid": "0.00",
        "consumed": "250.00",
        "sent": "100.00",
        "received": "0.00",
        "balance": "-150.00"
      }
    ]
  },
  "meta": { "requestId": "req_123" }
}
```

Cada saldo cumple `balance = paid - consumed + sent - received`. Los dos primeros campos reflejan gastos y los dos siguientes, pagos confirmados. Los importes son cadenas decimales en moneda base y la suma de balances es exactamente cero.

## Recálculo

```http
POST /api/v1/groups/{groupId}/balances/recalculate
Idempotency-Key: 79d574c0-7767-4adf-a770-b5ee591c13a8
```

El recálculo ordinario se desencadena automáticamente tras mutaciones financieras. Este endpoint existe para Owner/Administrator, recuperación operativa o reconciliación controlada. No acepta importes ni balances en el cuerpo.

El backend reconstruye la proyección de forma idempotente, persiste `calculatedAt`, limpia `isDirty` y crea evento `BalanceRecalculated` y auditoría. Si ya hay un recálculo en curso devuelve `409 BALANCE_RECALCULATION_IN_PROGRESS` o reutiliza la operación idempotente.

## Sugerencias de liquidación

```http
GET /api/v1/groups/{groupId}/settlement-suggestions
```

Disponible para cualquier miembro activo, incluido ReadOnly y en grupos archivados. Si el grupo no existe o el solicitante no es miembro activo, devuelve `404 GROUP_NOT_FOUND`.

La consulta calcula el balance actual del grupo y devuelve transferencias positivas en moneda base. Devuelve `suggestions: []` si todos los saldos son cero. Ignora `profileId` (simulación diferida) e `includeZeroBalances` (los saldos cero jamás originan transferencias). La operación es de solo lectura.

Respuesta `200`:

```json
{
  "data": {
    "groupId": "grp_123",
    "currency": "USD",
    "calculationProfile": { "id": "default", "version": 1 },
    "strategy": "MINIMUM_TRANSACTIONS",
    "basedOnCalculatedAt": "2027-06-14T15:12:00Z",
    "suggestions": [
      { "fromUser": "usr_juan", "toUser": "usr_ana", "amount": "250.00" }
    ]
  },
  "meta": { "requestId": "req_123" }
}
```

El algoritmo ordena empates de manera determinista según `Algorithms.md`. `basedOnCalculatedAt` indica cuándo se calculó el balance en esta misma consulta (ADR-020).

La respuesta incluye el perfil de cálculo del grupo en `calculationProfile`. Hoy solo existe `default` en su versión 1. La estrategia de liquidación permanece fija en `MINIMUM_TRANSACTIONS` hasta que el `CalculationEngine` la resuelva a partir del perfil.

Los balances y las sugerencias se consultan por separado. Si se registra un gasto entre ambas lecturas, los resultados pueden diferir hasta que se vuelva a abrir la pestaña «Balances».

## Simulaciones con perfil (diferidas)

Una simulación puede usar un perfil publicado sin activarlo en el grupo. Debe devolver el perfil/versionado utilizado y nunca persistir cambios en gastos, balances ni liquidaciones. Está destinada a comparar estrategias; los resultados históricos siguen ligados a la versión almacenada en cada gasto.

## Errores

| Código | Situación |
|---|---|
| `GROUP_NOT_FOUND` | Grupo inexistente o no accesible |
| `GROUP_ARCHIVED` | Operación mutante no permitida |
| `BALANCE_RECALCULATION_IN_PROGRESS` | Existe recálculo activo |
| `INVALID_CALCULATION_PROFILE` | Perfil de simulación inválido |
| `PERMISSION_DENIED` | Rol insuficiente |

No existe endpoint para editar un balance. Cualquier discrepancia se resuelve identificando y corrigiendo la operación fuente mediante una acción auditada.
