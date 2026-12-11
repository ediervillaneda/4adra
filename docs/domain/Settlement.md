# Settlement

> **Dominio:** 4adra / Settlement

`Settlement` registra un pago de un deudor a un acreedor en la moneda base de un grupo. Una sugerencia del optimizador solo representa una transferencia posible.

## Propiedades

`id`, `groupId`, `fromUser`, `toUser`, monto `Money`, nota opcional, `status`, `version`, `createdAt` y `confirmedAt`. La auditoría conserva el actor de cada operación.

## Invariantes

- Origen y destino son distintos. Pueden ser exmiembros con saldo.
- El monto es positivo y se valida contra la deuda del origen y el saldo a favor del destino, tanto al registrar como al confirmar.
- Quien paga registra su propio pago. Para un deudor que ya salió, puede registrarlo quien recibe o un Owner.
- Puede confirmar quien recibe, un Owner o un Administrator activo, con excepción de quien paga. Solo lectura y grupos archivados permiten consultar el historial.
- Los pagos parciales están permitidos. Los pendientes pueden sumar más que la deuda porque solo las confirmaciones afectan el balance.

## Transición

`PENDING → CONFIRMED`. Confirmar una vez aplica el pago a balances y sugerencias en las siguientes consultas. La validación usa una versión condicional del estado financiero y el cambio se escribe junto con la auditoría. Un pago confirmado es inmutable. El rechazo y la cancelación se incorporarán en la historia #3 de la pieza 4.

## Auditoría

`SettlementCreated` y `SettlementConfirmed` se registran con el actor, pago, fecha, identificador de la solicitud y valores anterior y posterior.
