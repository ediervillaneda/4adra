# Liquidaciones

> **Área:** API / Liquidaciones  
> **Versión API:** v1

Una liquidación registra un pago en la moneda base del grupo. Entra en el historial como `PENDING`. Solo al pasar a `CONFIRMED` cambia los balances y las sugerencias. Los gastos y sus repartos conservan sus valores.

## Registrar un pago

```http
POST /api/v1/groups/{groupId}/settlements
Idempotency-Key: 3e3545ed-9fef-4e65-aecc-9951e40a70f5
```

```json
{
  "fromUser": "usr_juan",
  "toUser": "usr_ana",
  "amount": "250.00",
  "note": "Hotel"
}
```

Quien debe registra su pago. Si el deudor es un exmiembro, puede registrarlo quien recibe o un Owner activo. Los pagos pueden involucrar a exmiembros con saldo. Solo lectura puede consultar el historial. El monto es una cadena decimal positiva con la precisión de la moneda base. La nota es opcional, admite hasta 500 caracteres y se guarda sin espacios iniciales ni finales.

La API valida la deuda de quien paga y el saldo a favor de quien recibe. Se admiten pagos parciales y varios pendientes que en conjunto superen esos saldos. Cada pendiente se vuelve a validar al confirmar.

Respuesta `201`:

```json
{
  "data": {
    "id": "set_123",
    "groupId": "grp_123",
    "fromUser": "usr_juan",
    "toUser": "usr_ana",
    "amount": "250.00",
    "currency": "USD",
    "note": "Hotel",
    "status": "PENDING",
    "createdAt": "2027-06-14T15:15:00Z",
    "confirmedAt": null,
    "resourceVersion": 1,
    "canConfirm": false
  },
  "meta": { "requestId": "req_123" }
}
```

## Consultar el historial

```http
GET /api/v1/groups/{groupId}/settlements
```

Devuelve `200`, con un arreglo en `data` ordenado por `createdAt` descendente y, en caso de empate, por ID ascendente. Todo miembro activo puede consultar, incluso Solo lectura y en grupos archivados. `canConfirm` indica si el actor tiene permiso para confirmar ese pendiente. La deuda y el saldo a favor se comprueban al solicitar la confirmación.

## Confirmar un pago

```http
POST /api/v1/groups/{groupId}/settlements/{settlementId}/confirm
If-Match: 1
Idempotency-Key: c19c5c61-af0e-4bbf-a8e2-3f3f8f0a6de7
```

Puede confirmar quien recibe, un Owner o un Administrator activo. Quien paga carece de permiso incluso si es Owner o Administrator. Un Owner puede confirmar el pago que registró por un exmiembro. La respuesta `200` devuelve el pago con estado `CONFIRMED`, `confirmedAt`, versión incrementada y `canConfirm: false`.

El servidor revalida los dos saldos vigentes. El batch de D1 condiciona la escritura a que sigan vigentes los gastos activos, sus versiones, las liquidaciones confirmadas, el permiso del actor y la versión del pago. Si otra escritura cambió el estado financiero, vuelve a consultar y validar antes de reintentar. Si el monto excede alguno de los saldos, devuelve `409 SETTLEMENT_AMOUNT_EXCEEDS_DEBT` y el pago sigue pendiente.

## Idempotencia y auditoría

Registrar y confirmar requieren una `Idempotency-Key` UUID. La clave es única por actor entre ambas operaciones de liquidación. Un reintento con la misma clave y contenido devuelve el mismo pago en su estado actual y conserva el código de éxito de la operación, incluso si el grupo se archivó o el actor pasó a Solo lectura después de la escritura. El actor debe seguir siendo miembro activo. Reutilizar una clave con contenido distinto devuelve `409 IDEMPOTENCY_CONFLICT`. Se registra `SettlementCreated` o `SettlementConfirmed` una sola vez, en el mismo batch que el cambio.

## Errores

| HTTP | Código | Situación |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Cuerpo o encabezado inválido |
| 400 | `INVALID_SETTLEMENT_AMOUNT` | Monto no positivo o formato inválido |
| 400 | `SELF_SETTLEMENT` | Origen y destino coinciden |
| 403 | `PERMISSION_DENIED` | Actor sin permiso para la operación |
| 404 | `GROUP_NOT_FOUND` | Grupo inexistente o actor sin membresía activa |
| 404 | `SETTLEMENT_NOT_FOUND` | Pago inexistente o de otro grupo |
| 409 | `GROUP_ARCHIVED` | El grupo solo permite consultar el historial |
| 409 | `SETTLEMENT_AMOUNT_EXCEEDS_DEBT` | El monto supera la deuda o el saldo a favor vigentes |
| 409 | `INVALID_SETTLEMENT_STATE` | El pago ya está confirmado |
| 409 | `STALE_VERSION` | Versión distinta de `If-Match` o cambios concurrentes que impiden aplicar la operación |
| 409 | `IDEMPOTENCY_CONFLICT` | Clave reutilizada con contenido distinto |

Cancelar o rechazar pagos pendientes queda para la historia #3 de la pieza 4.
