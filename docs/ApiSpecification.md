# ApiSpecification.md

> **Proyecto:** 4adra  
> **Versión:** 1.0  
> **Estado:** Draft

## Objetivo

Define el contrato HTTP público para el cliente web (PWA). Un Cloudflare Worker (`4adra`, Hono) implementa la API y es la única vía para operaciones críticas; las reglas de negocio y autorización se ejecutan en el servidor.

## Convenciones generales

- Base URL: `https://4adra.edier.me/api/v1` (local: `http://localhost:8787/api/v1`).
- HTTPS y JSON UTF-8 obligatorios (en local, HTTP).
- Autenticación: cookie de sesión `HttpOnly` de Better Auth, emitida tras "Continuar con Google" (ver `api/Auth.md`). Mismo origen que la PWA; sin CORS.
- Fechas: ISO 8601 en respuestas; TEXT ISO-8601 UTC en D1.
- Monedas: ISO-4217; importes como cadenas decimales (`"125.50"`), nunca punto flotante.
- IDs opacos; el cliente no interpreta su estructura.
- Gastos y pagos exigen el encabezado `Idempotency-Key` UUID, salvo la eliminación y la restauración de gastos, que requieren únicamente `If-Match`; la edición de gastos requiere ambos. Crear un grupo lo admite (la PWA lo envía; es opcional por compatibilidad). Repetir clave y carga devuelve el mismo resultado. Las demás mutaciones se pueden repetir sin clave: no duplican datos (dejan el mismo resultado o responden `404`/`409`; revisión en `docs/checklists/Fase1-MVP.md`).

## Respuestas y errores

```json
{ "data": {}, "meta": { "requestId": "req_123" } }
```

```json
{
  "error": {
    "code": "INVALID_SPLIT",
    "message": "La distribución no totaliza el gasto.",
    "details": [{ "field": "splits", "reason": "TOTAL_MISMATCH" }]
  },
  "meta": { "requestId": "req_123" }
}
```

| HTTP | Código | Uso |
|---|---|---|
| 400 | `VALIDATION_ERROR`, `INVALID_SPLIT`, `INVALID_AMOUNT` | Solicitud inválida |
| 401 | `UNAUTHENTICATED` | Cookie de sesión ausente, alterada o expirada |
| 403 | `PERMISSION_DENIED` | Permisos insuficientes |
| 404 | `GROUP_NOT_FOUND` | Recurso inexistente o no visible |
| 409 | `STALE_VERSION`, `CONFLICT`, `GROUP_ARCHIVED`, `GROUP_HAS_BALANCES`, `IDEMPOTENCY_CONFLICT` | Conflicto de concurrencia o de estado |
| 422 | `CURRENCY_MISMATCH`, `MEMBER_NOT_ACTIVE` | Regla de dominio incumplida |
| 429 | `RATE_LIMITED` | Límite de solicitudes |
| 500 | `INTERNAL_ERROR` | Error inesperado |

Listas: `limit` entre 1 y 100 (25 por defecto) y `pageToken` para paginación.

La tabla anterior es un resumen; cada recurso documenta su catálogo completo de códigos en `docs/api/*.md` (por ejemplo `MEMBER_ALREADY_ACTIVE`, `LAST_OWNER`, `MEMBER_HAS_BALANCE` en `Members.md`, o `SELF_SETTLEMENT`, `SETTLEMENT_AMOUNT_EXCEEDS_DEBT` en `Settlements.md`).

## Recursos

### Perfil autenticado

| Método y ruta | Descripción |
|---|---|
| `GET /me` | Obtiene el perfil actual |
| `PATCH /me` | Actualiza nombre, foto, idioma, zona horaria y moneda preferida |

### Grupos y miembros

| Método y ruta | Descripción |
|---|---|
| `POST /groups` | Crea grupo y membresía Owner |
| `GET /groups` | Lista grupos del usuario |
| `GET /groups/{groupId}` | Consulta grupo |
| `PATCH /groups/{groupId}` | Edita el nombre y la descripción (Owner/Administrator; la moneda base no cambia) |
| `POST /groups/{groupId}/archive` | Archiva el grupo (solo Owner; irreversible desde la app) si todos los balances, incluidos los de exmiembros, están en cero. Si queda saldo, devuelve `409 GROUP_HAS_BALANCES`. Si ya estaba archivado, devuelve `200` sin cambios |
| `GET /groups/{groupId}/members` | Lista miembros |
| `POST /groups/{groupId}/members/invitations` | Invita miembro |
| `GET /invitations` | Lista las invitaciones pendientes y vigentes dirigidas al correo del actor |
| `POST /invitations/{invitationId}/accept` | Acepta una invitación pendiente dirigida al actor |
| `POST /invitations/{invitationId}/decline` | Rechaza una invitación pendiente dirigida al actor |
| `POST /groups/{groupId}/members/invite-link` | Crea el enlace de invitación del grupo y reemplaza el anterior (Owner/Administrator) |
| `GET /invite-links/{code}` | Muestra a qué grupo invita un enlace vigente |
| `POST /invite-links/{code}/join` | El actor entra como Member al grupo del enlace |
| `PATCH /groups/{groupId}/members/{userId}` | Cambia el rol de un miembro activo (Owner) |
| `DELETE /groups/{groupId}/members/{userId}` | Remueve a un miembro activo (Owner; Administrator solo a Member/ReadOnly; nunca a sí mismo; exige balance cero) |
| `POST /groups/{groupId}/leave` | El actor abandona el grupo (cualquier rol; un Owner, solo si queda otro Owner; exige balance cero) |

```json
POST /groups
{
  "name": "Viaje Guatemala",
  "description": "Vacaciones 2027",
  "defaultCurrency": "USD",
  "calculationProfileId": "default-v1"
}
```

Salir y remover devuelven `409 MEMBER_HAS_BALANCE` cuando el balance de la persona es positivo o negativo. El cálculo incluye los gastos activos y los pagos confirmados. Si cambian durante la operación, se vuelve a evaluar antes de modificar la membresía.

### Gastos

| Método y ruta | Descripción |
|---|---|
| `POST /groups/{groupId}/expenses` | Registra un gasto y su reparto. Al escribir verifica el estado del grupo, la membresía activa y el rol del autor |
| `GET /groups/{groupId}/expenses` | Lista gastos activos (predeterminado) o eliminados con `status=DELETED` en un grupo activo, para Owner, Administrator y Member |
| `GET /groups/{groupId}/expenses/{expenseId}` | Consulta gasto |
| `PATCH /groups/{groupId}/expenses/{expenseId}` | Edita un gasto activo con el cuerpo completo del alta, `If-Match` e `Idempotency-Key` |
| `DELETE /groups/{groupId}/expenses/{expenseId}` | Borrado lógico con `If-Match` obligatorio. Devuelve `200` también al repetir un borrado autorizado |
| `POST /groups/{groupId}/expenses/{expenseId}/restore` | Restaura con `If-Match` obligatorio de la lista de eliminados. Devuelve `200` sin efectos si el gasto ya está activo y el actor tiene permiso |

```json
POST /groups/grp_123/expenses
{
  "title": "Hotel",
  "description": "Primera noche",
  "categoryId": "lodging",
  "paidBy": "usr_ana",
  "amount": "500.00",
  "currency": "USD",
  "exchangeRate": "1.000000",
  "expenseDate": "2027-06-14T00:00:00Z",
  "expenseTime": "18:45",
  "split": {
    "type": "PERCENTAGE",
    "participants": [
      { "userId": "usr_ana", "percentage": "50" },
      { "userId": "usr_juan", "percentage": "50" }
    ]
  }
}
```

El servidor valida miembros activos, congela tasa y versión del perfil, y guarda auditoría; el balance se calcula al consultarlo (ADR-020). Actualizaciones requieren `If-Match: <resourceVersion>` y devuelven `409 STALE_VERSION` si hay desfase.

### Balances, sugerencias y liquidaciones

| Método y ruta | Descripción |
|---|---|
| `GET /groups/{groupId}/balances` | Obtiene el balance calculado al consultar (ADR-020) |
| `POST /groups/{groupId}/balances/recalculate` | Recálculo administrativo autorizado |
| `GET /groups/{groupId}/settlement-suggestions` | Genera sugerencias en moneda base a partir del balance de la consulta. Acceso para cualquier miembro activo, incluido ReadOnly y en grupos archivados. Devuelve `404 GROUP_NOT_FOUND` a quienes carecen de membresía activa. Ignora `profileId` e `includeZeroBalances` |
| `POST /groups/{groupId}/settlements` | Registra un pago en moneda base con `Idempotency-Key` |
| `GET /groups/{groupId}/settlements` | Lista el historial para cualquier miembro activo, incluido Solo lectura y grupos archivados |
| `POST /groups/{groupId}/settlements/{settlementId}/confirm` | Confirma un pendiente con `If-Match` e `Idempotency-Key` |
| `POST /groups/{groupId}/settlements/{settlementId}/cancel` | Cancela un pendiente con `If-Match` e `Idempotency-Key`, sin cuerpo |
| `POST /groups/{groupId}/settlements/{settlementId}/reject` | Rechaza un pendiente con `If-Match` e `Idempotency-Key`, sin cuerpo |

```json
POST /groups/grp_123/settlements
{
  "fromUser": "usr_juan",
  "toUser": "usr_ana",
  "amount": "250.00",
  "note": "Hotel"
}
```

Solo quien recibe, un Owner o un Administrator puede confirmar o rechazar, con excepción de quien paga. Cancela quien paga o, si es exmiembro, quien recibe o un Owner. Registrar y confirmar validan los saldos vigentes de ambas partes. Solo la confirmación cambia los balances y las sugerencias en las siguientes consultas. Las respuestas incluyen `canConfirm`, `canCancel` y `canReject`. Ver [Liquidaciones](api/Settlements.md) para los permisos y errores.

### Categorías

| Método y ruta | Descripción |
|---|---|
| `GET /categories` | Lista el catálogo global de categorías (compartido por todos los grupos) |

Las categorías son un catálogo gestionado por la plataforma, no por cada grupo; este endpoint es de solo lectura para los clientes. Su administración (alta/edición) es una operación interna fuera del alcance de este contrato.

### Perfiles, reportes y adjuntos

| Método y ruta | Descripción |
|---|---|
| `GET /calculation-profiles` | Lista perfiles disponibles |
| `GET /calculation-profiles/{profileId}` | Consulta perfil y versión |
| `GET /groups/{groupId}/calculation-profile` | Perfil activo del grupo y sus reglas (cualquier miembro; implementado) |
| `PUT /groups/{groupId}/calculation-profile` | Activa perfil para cálculos futuros |
| `POST /groups/{groupId}/reports` | Solicita CSV, XLSX, PDF o JSON |
| `POST /groups/{groupId}/expenses/{expenseId}/attachments/upload-url` | Crea URL firmada de carga |
| `DELETE /groups/{groupId}/expenses/{expenseId}/attachments/{attachmentId}` | Elimina adjunto autorizado |

Los perfiles publicados son inmutables. Solo Owner o Administrator pueden activar uno, conforme a política del grupo.

## Eventos y versionado

Las mutaciones emiten eventos internos: `ExpenseCreated`, `ExpenseUpdated`, `ExpenseDeleted`, `SettlementCreated`, `SettlementConfirmed`, `MemberInvited`, `GroupArchived` y `BalanceRecalculated`.

La versión mayor está en la ruta (`v1`). Agregar campos opcionales es compatible; eliminar o cambiar semántica exige una nueva versión mayor y un periodo de deprecación de al menos 90 días entre el anuncio y el retiro de la versión anterior (ADR-011).
