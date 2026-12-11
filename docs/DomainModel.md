# DomainModel.md

> **Proyecto:** 4adra  
> **Versión:** 1.0  
> **Estado:** Draft

## Objetivo

Define los conceptos del negocio, sus relaciones e invariantes. El dominio es independiente de Cloudflare, D1, Better Auth, Angular, API, JSON y bases de datos.

## Modelo general

```text
User -- Membership -- Group
                       ├── Invitation
                       ├── Expense -- Split
                       │             └── Attachment
                       ├── Settlement
                       ├── Balance
                       └── AuditLog
```

## Entidades

### User

Persona registrada. Propiedades: `Id`, `DisplayName`, `Email`, `PhotoUrl`, `PreferredCurrency`, `Language`, `TimeZone`, `CreatedAt`, `UpdatedAt`, `Status`. Puede participar en grupos, registrar gastos y realizar liquidaciones.

### Group

Conjunto que comparte gastos (`Id`, `Name`, `Description`, `Image`, `DefaultCurrency`, `CreatedBy`, fechas y `Status`). Administra miembros, gastos y liquidaciones. Es el agregado raíz.

### Membership

Relación usuario-grupo: `UserId`, `GroupId`, `Role`, `JoinedAt`, `Status`. Roles: `Owner`, `Administrator`, `Member`, `ReadOnly`.

### Invitation

Solicitud de incorporación a un grupo, previa a la `Membership`: `Id`, `GroupId`, `Email`, `Role` propuesto, `Status` (`PENDING`, `ACCEPTED`, `DECLINED`, `EXPIRED`, `REVOKED`), `ExpiresAt`, `CreatedBy`, `CreatedAt`. Aceptarla crea o reactiva una `Membership` `ACTIVE` de forma idempotente; una invitación vencida, revocada o ya procesada no puede reutilizarse. Ver `docs/api/Members.md` para el contrato completo.

### Expense

Pago registrado: `Id`, `GroupId`, `Title`, `Description`, `CategoryId`, `PaidBy`, `Currency`, `ExchangeRate`, `OriginalAmount`, `ConvertedAmount`, `ExpenseDate`, autor, fechas y estado. Conserva su información y tasa histórica.

Cada edición incrementa la versión del gasto y agrega una fila de solo inserción a `expense_revisions` en la misma operación atómica que actualiza el gasto y sus repartos. La fila conserva la versión reemplazada, el estado anterior del gasto y sus repartos, quién lo editó, cuándo y los datos de idempotencia de la solicitud. La migración `0009_expense_revisions.sql` impide actualizar o eliminar las revisiones mediante triggers de D1.

Eliminar un gasto cambia su estado a `DELETED`, incrementa la versión y actualiza la fecha de modificación. El gasto, su reparto y sus revisiones se conservan.

### Split

Distribución: `ExpenseId`, `UserId`, `SplitType`, `Amount`, `Percentage`, `Shares`.

### Settlement

Pago que reduce la deuda al confirmarse. Un pago pendiente puede quedar confirmado, cancelado o rechazado. Los estados finales se conservan en el historial. Propiedades: `Id`, `GroupId`, `FromUser`, `ToUser`, `Amount` (Money en moneda base), `Note`, `Status`, `Version`, `CreatedAt`, `ConfirmedAt`.

### Balance

Posición regenerable por usuario y grupo: `GroupId`, `UserId`, `Paid`, `Consumed`, `Sent`, `Received` y `Balance`. No es fuente de verdad permanente.

### Otros

- `Category`: `Id`, `Name`, `Color`, `Icon`, `Order`.
- `Attachment`: `Id`, `ExpenseId`, archivo, MIME, clave del objeto en R2 y datos de carga.
- `AuditLog`: identidad, entidad, operación, valor anterior/nuevo, usuario y fecha. Nunca se borra.

## Value objects

- `Money`: `Amount`, `Currency`.
- `Currency`: código ISO, símbolo y decimales.
- `ExchangeRate`: origen, destino, tasa, captura y proveedor; queda inmutable después de usarse.
- `Percentage` (0 a 100), `Email`, `UserId`, `GroupId`, `ExpenseId`.

## Servicios de dominio

- `BalanceCalculator`: recalcular y validar balances.
- `DebtOptimizer`: minimizar pagos, eliminar ciclos y sugerir transferencias.
- `CurrencyConverter`: convertir y congelar tasas.
- `SettlementStrategy`: generar sugerencias a partir de balances en moneda base. La implementación `MinimumTransactions` empareja al mayor deudor con el mayor acreedor y resuelve empates por `UserId` ascendente. Cada sugerencia contiene origen, destino y monto, sin crear una entidad `Settlement`.
- `CalculationEngine`: resuelve estrategias versionadas de reparto, balance, moneda, redondeo y liquidación.

## Perfiles de cálculo

`CalculationProfile` es un perfil versionado con `Id`, `Name`, versión, estrategias de reparto, liquidación, moneda, balance y redondeo. Un grupo referencia el perfil activo. Todo gasto conserva la versión aplicada al crearse para garantizar reproducibilidad. El perfil publicado `default` v1 define `MINIMUM_TRANSACTIONS` como estrategia de liquidación.

## Agregado e invariantes

`Group` es el agregado raíz y contiene miembros, gastos, liquidaciones y balances. Las modificaciones respetan sus reglas.

- Debe existir al menos un `Owner` activo.
- Un miembro no puede abandonar el grupo ni ser removido mientras su balance en ese grupo sea distinto de cero.
- Todo gasto pertenece a un grupo y tiene un solo pagador.
- Todo participante del reparto pertenece al grupo.
- Los splits suman el total del gasto.
- Una liquidación exige dos personas distintas y un monto que no supere ni la deuda del origen ni el saldo a favor del destino.
- Las tasas usadas no cambian.
- Un balance debe poder regenerarse únicamente desde gastos, splits y liquidaciones.

## Eventos de dominio

`GroupCreated`, `GroupArchived`, `MemberInvited`, `MemberRemoved`, `ExpenseCreated`, `ExpenseUpdated`, `ExpenseDeleted`, `ExpenseRestored`, `SettlementCreated`, `SettlementConfirmed`, `SettlementCancelled`, `BalanceRecalculated`, `CategoryCreated` y `ExchangeRateCaptured`.
