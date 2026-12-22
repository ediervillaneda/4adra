# DatabaseSchema.md

> **Proyecto:** 4adra  
> **Versión:** 2.0  
> **Base de datos:** Cloudflare D1 (SQLite), ADR-015  
> **Estado:** Draft

## Objetivo y principios

Define el esquema relacional de D1. Principios:

- Llaves foráneas reales y restricciones `CHECK`/`UNIQUE` como primera línea de integridad.
- Índices para las consultas frecuentes.
- Escrituras atómicas con `db.batch([...])`.
- Ningún dato financiero duplicado como fuente de verdad.

Todo cambio de esquema se hace con una **migración nueva** y se documenta aquí.

El esquema completo de referencia está en [`docs/examples/D1Schema.sql`](examples/D1Schema.sql). Las tablas que existen hoy están en [`backend/migrations/`](../backend/migrations/).

## Convenciones

- **Nombres:** tablas y columnas en `snake_case`. Las tablas de Better Auth (`user`, `session`, `account`, `verification`) conservan los nombres camelCase que exige la librería.
- **IDs:** `TEXT PRIMARY KEY` con UUID v7 generado en el backend; nunca incrementales. El `UserId` del dominio es el `user.id` de Better Auth.
- **Fechas de dominio:** `TEXT` ISO-8601 UTC con milisegundos (`2026-11-11T15:04:05.000Z`). Ordenan y comparan correctamente como texto.
- **Dinero:** `amount`, `original_amount`, `converted_amount`, `exchange_rate`, `paid`, `consumed`, `balance` y `percentage` se guardan como `TEXT` decimal exacto (`"500.00"`), **nunca `REAL`**. Los valida el value object `Money` con `Decimal.js`. `shares` es `INTEGER`.
- **Monedas:** ISO-4217 (`USD`, `COP`, `EUR`, `MXN`, `GTQ`).
- **Soft delete:** `status` con `CHECK (status IN ('ACTIVE','ARCHIVED','DELETED'))`. Nunca se borran físicamente la auditoría, las liquidaciones confirmadas ni las tasas históricas.
- **Integridad referencial:** `PRAGMA foreign_keys` está activo en D1.

## Tablas existentes (`0001_init.sql`, `0002_allowed_emails.sql`)

| Tabla | Dueño | Propósito |
|---|---|---|
| `user`, `session`, `account`, `verification` | Better Auth (ADR-016) | Identidad de Google, sesiones (cookie) y cuentas vinculadas |
| `users` | Dominio | Perfil: nombre visible, correo, foto, moneda preferida, idioma, zona horaria, estado (`ACTIVE`/`DISABLED`). `id` → `user(id)` con `ON DELETE RESTRICT` |
| `audit_logs` | Dominio | Auditoría de solo inserción: `actor_id`, `entity`, `entity_id`, `operation`, `request_id`, `occurred_at`, `created_at` |
| `allowed_emails` (`0002`) | Dominio | Lista de acceso (ADR-018): `email` en minúsculas (`CHECK`), `note`, `created_at`, `revoked_at`. Solo los correos vigentes pueden registrar una cuenta nueva |

`audit_logs` tiene los triggers `audit_logs_no_update` y `audit_logs_no_delete` (`RAISE(ABORT, 'audit_logs es inmutable')`). Así la base misma impide alterar la auditoría (ADR-006).

## Grupos y membresías (migración `0003_groups`, pieza 2)

| Tabla | Claves e integridad | Notas |
|---|---|---|
| `groups` | FK `created_by` → `users`; `CHECK` sobre la longitud del nombre (1 a 120), la descripción (hasta 500) y la moneda (COP, USD, EUR, MXN o GTQ) | Estado `ACTIVE`/`ARCHIVED`; `version` para `If-Match`. El perfil de cálculo se agrega con los gastos |
| `group_members` | `UNIQUE (group_id, user_id)`; FK a `groups` y `users`; índice `(user_id, status)` | Rol `OWNER`/`ADMINISTRATOR`/`MEMBER`/`READ_ONLY`; estado `ACTIVE`/`REMOVED`. Reemplaza el ID determinista de ADR-010 |

El grupo y la membresía Owner de quien lo crea se insertan en el mismo `db.batch`.

## Invitaciones (migración `0004_invitations`, pieza 2)

| Tabla | Claves e integridad | Notas |
|---|---|---|
| `invitations` | FK `group_id` → `groups` e `invited_by` → `users`; `CHECK` de rol (`ADMINISTRATOR`/`MEMBER`/`READ_ONLY`) y de estado; índices `(group_id, status)` y `(email, status)` | Correo normalizado; `expires_at` = `created_at` + 7 días (ADR-011). Una invitación nunca se borra: conserva su estado final |

## Enlaces de invitación (migración `0005_invite_links`, pieza 2)

| Tabla | Claves e integridad | Notas |
|---|---|---|
| `invite_links` | FK `group_id` → `groups` y `created_by` → `users`; `code_hash` `UNIQUE`; índice único parcial `(group_id) WHERE replaced_at IS NULL` | Solo el hash SHA-256 del código (128 bits aleatorios); el código nunca se guarda. `expires_at` = `created_at` + 7 días. Crear otro enlace marca el anterior con `replaced_at` en el mismo `db.batch`; un enlace nunca se borra |
| `calculation_profiles` | PK `(id, version)`; triggers `BEFORE UPDATE` y `BEFORE DELETE` que abortan | Versiones publicadas inmutables (ADR-005). Semilla `default` v1: `EQUAL`, `CLASSIC`, `MINIMUM_TRANSACTIONS`, `HISTORIC_RATE`, `HALF_EVEN` (migración `0006`) |
| `groups` (perfil) | `calculation_profile_id` (`'default'`) y `calculation_profile_version` (`1`) por defecto | SQLite no suma una FK compuesta con `ALTER TABLE`: la referencia al perfil la exige `expenses` |
| `expenses` | FK `group_id`, `paid_by`, `created_by` → `users`; FK `(calculation_profile_id, calculation_profile_version)` → `calculation_profiles`; `UNIQUE (created_by, idempotency_key)`; índice `(group_id, status, expense_date)` | Exactamente un pagador; montos `TEXT` exactos con los decimales de la moneda; tasa (`1` por ahora), monto convertido y versión del perfil congelados al crear. `request_fingerprint` (contenido normalizado) distingue un reintento de un conflicto. Estados `ACTIVE`/`DELETED`. `expense_time` (`TEXT` nullable, `HH:MM` sin zona; migración `0012`) guarda la hora opcional, solo para mostrar y ordenar. `category_id` (`TEXT` nullable; migración `0013`) guarda el id del catálogo fijo (ADR-022) |
| `expense_splits` | PK `(expense_id, user_id)`; FK a `expenses` y `users` | La parte de cada participante (`TEXT`, puede ser `0`) y, en un reparto `PERCENTAGE`, su `percentage` (`TEXT`, migración `0007`) en un reparto `CUSTOM`, el porcentaje solo de quienes lo tienen (su ausencia marca un importe fijo; sin migración) o, en un reparto `SHARES`, su número de partes (`shares INTEGER`, migración `0008`). Ambas columnas son anulables. Se escriben en el mismo `db.batch` que el gasto cuando se crea o se reemplaza su versión |
| `expense_revisions` | PK `id`; FK `expense_id` a `expenses` y `actor_id` a `users`; únicas `(expense_id, replaced_version)` y `(actor_id, idempotency_key)` | Historial inmutable (migración `0009`). Guarda la fecha de edición, la versión reemplazada, la clave y la huella del pedido, y el estado anterior del gasto y de sus repartos en JSON. El mismo `db.batch` inserta la revisión, actualiza el gasto si coincide la versión y reemplaza sus repartos. Los triggers rechazan cambios y borrados de revisiones |
| `settlements` | PK `id`; FK a grupo y a los usuarios de origen y destino; `CHECK (from_user <> to_user)` | Monto `TEXT` en moneda base, nota opcional, estado `PENDING`, `CONFIRMED`, `CANCELLED` o `REJECTED`, versión, fecha de creación y fecha de confirmación (migraciones `0010` y `0011`) |
| `settlement_mutations` | PK `id`; FK a actor y liquidación; única `(actor_id, idempotency_key)` | Huella de cada mutación exitosa. La FK a la liquidación es diferida porque el batch reserva la clave antes de escribir el pago (migración `0010`) |

La migración `0011` reconstruye `settlements` y `settlement_mutations`, conserva sus filas e índices y mantiene activa la FK diferida durante la copia.

La migración `0010` también agrega `previous_values` y `new_values` a `audit_logs` para conservar los valores anterior y posterior de cada mutación de liquidaciones como JSON. Las entradas anteriores conservan esos campos nulos.

Los gastos usan las mismas columnas: `ExpenseCreated`, `ExpenseUpdated`, `ExpenseDeleted` y `ExpenseRestored` (`entity` = `Expense`, `entity_id` = id del gasto) se insertan en el mismo batch que el cambio, así que no puede existir uno sin el otro. Las entradas anteriores, escritas por el middleware con la ruta como `entity`, se conservan.

La migración `0014` agrega `settlements.reverses_id` (nullable y único): en una anulación, el pago que deshace (ADR-023).

## Tablas previstas (se crean en la fase que las implemente)

| Tabla | Claves e integridad | Notas |
|---|---|---|
| `exchange_rates` | Índice `(from_currency, to_currency, captured_at)` | Una tasa usada no cambia (triggers) |
| `balances` | PK `(group_id, user_id)` | Proyección regenerable; nunca se edita manualmente. No existe todavía: el balance se calcula al consultar (ADR-020) |
| `notifications` | Índice `(user_id, created_at)` | Usuario, título, mensaje, lectura y fecha |
| `app_settings` | — | JSON de monedas, regionalización, límites (ADR-011) y versiones mínimas |

## Índices

**Existentes:**
- `session_userId_idx`, `account_userId_idx`, `verification_identifier_idx`
- `idx_audit_logs_entity (entity, entity_id)`
- `idx_expenses_group_status_date (group_id, status, expense_date)`
- `idx_groups_idempotency (created_by, idempotency_key)`, único (`0015`)
- `idx_settlements_reverses (reverses_id)`, único parcial (`0014`)
- `idx_group_members_user_status (user_id, status)` (`0003`)
- `idx_invitations_group_status (group_id, status)`, `idx_invitations_email_status (email, status)` (`0004`)
- `idx_invite_links_current_per_group (group_id) WHERE replaced_at IS NULL`, único (`0005`)
- `idx_settlements_history (group_id, created_at DESC, id)` y `idx_settlements_status (group_id, status, id)` (`0010`, recreados en `0011`)

## Atomicidad

Para registrar o confirmar un pago, el batch compara la lista de IDs y versiones de gastos activos y la lista de IDs de pagos confirmados con las usadas al validar los saldos. Comprueba el estado del grupo, el rol del actor y la membresía del deudor. En la confirmación también exige el estado pendiente y la versión esperada. Si se cumplen las condiciones, reserva la clave idempotente, escribe el pago y agrega una entrada en `audit_logs`. Si la reserva falla, el batch no cambia ninguna fila.

D1 no ofrece transacciones interactivas: no se puede leer y luego escribir dentro de una misma transacción. Las operaciones de varias filas se envían como un único `db.batch([...])`, que es atómico; un ejemplo es un gasto junto con sus splits.

Las validaciones que necesitan leer antes de escribir se hacen en el caso de uso y se protegen con restricciones de la base. Por ejemplo, `UNIQUE` evita una membresía duplicada aunque haya dos solicitudes concurrentes.

## Migraciones

- **Ubicación:** `backend/migrations/NNNN_descripcion.sql`, numeradas y aplicadas en orden por Wrangler (tabla interna `d1_migrations`).
- **Comandos:**
  - Local: `npm run db:migrate:local`.
  - Producción: `npm run db:migrate:remote`, que CI ejecuta antes de `wrangler deploy` en `main`.
- **Inmutabilidad:** una migración aplicada **nunca se edita**. Para corregirla se crea otra.
- **Compatibilidad:** se mantiene cuando sea posible (agregar columnas con default, evitar renombrados destructivos). Una migración con impacto en datos se registra en `Decisions.md`.
- **Pruebas:** las de integración aplican todas las migraciones sobre una D1 local antes de cada archivo (`test/integration/applyMigrations.ts`).

## Denormalización

Solo se denormaliza cuando reduce lecturas de forma significativa y la sincronización está clara; por ejemplo, el nombre del grupo en una notificación. Los datos financieros no se duplican como fuente de verdad.
