# Settlement

> **Dominio:** 4adra / Settlement

`Settlement` registra un pago de un deudor a un acreedor en la moneda base de un grupo. Una sugerencia del optimizador solo representa una transferencia posible.

## Propiedades

`id`, `groupId`, `fromUser`, `toUser`, monto `Money`, nota opcional, `status`, `version`, `createdAt` y `confirmedAt`. La auditoría conserva el actor de cada operación.

## Invariantes

- Origen y destino son distintos. Pueden ser exmiembros con saldo.
- El monto es positivo y se valida contra la deuda del origen y el saldo a favor del destino, tanto al registrar como al confirmar.
- Quien paga registra su propio pago. Para un deudor que ya salió, puede registrarlo quien recibe o un Owner.
- Puede confirmar o rechazar quien recibe, un Owner o un Administrator activo, con excepción de quien paga. Solo lectura y grupos archivados permiten consultar el historial.
- Cancela quien paga. Si quien paga es un exmiembro, cancela quien recibe o un Owner.
- Los pagos parciales están permitidos. Los pendientes pueden sumar más que la deuda porque solo las confirmaciones afectan el balance.

## Transición

Desde `PENDING` se puede pasar una sola vez a `CONFIRMED`, `CANCELLED` o `REJECTED`. Solo la confirmación aplica el pago a balances y sugerencias y revalida la deuda y el saldo a favor. Las tres transiciones comprueban la versión del pago y se escriben con su auditoría. Los tres estados finales son inmutables.

## Auditoría

`SettlementCreated`, `SettlementConfirmed`, `SettlementCancelled` y `SettlementRejected` se registran con el actor, pago, fecha, identificador de la solicitud y valores anterior y posterior.
