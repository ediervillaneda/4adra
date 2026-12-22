# Groups.md

> **Área:** API / Grupos y membresías  
> **Versión API:** v1

## Crear grupo

```http
POST /api/v1/groups
Idempotency-Key: 591c3f9b-1f61-4c0f-8e4b-e3ebba0fa001
```

```json
{
  "name": "Viaje Guatemala",
  "description": "Vacaciones 2027",
  "defaultCurrency": "USD",
  "calculationProfileId": "default-v1"
}
```

**Implementado (pieza 2, historia #1).** El actor se crea como miembro `OWNER`. `description` es opcional; vacía equivale a `null`. Por ahora `calculationProfileId` se ignora: el perfil de cálculo llega con los gastos. Si no se indica `calculationProfileId`, se utiliza el perfil predeterminado vigente. Responde `201` con grupo, membresía y versión de perfil activa.

Validar: nombre de 1 a 120 caracteres después de recortar espacios, descripción de hasta 500, moneda admitida (COP, USD, EUR, MXN o GTQ) y perfil disponible. Los errores responden `400 VALIDATION_ERROR` con detalle por campo (`length_1_to_120`, `max_length_500`, `must_be_string`, `unsupported_currency` o `must_be_object`). El nombre no necesita ser único globalmente.

## Consultar y listar grupos

```http
GET /api/v1/groups?status=ACTIVE&limit=25&pageToken=...
GET /api/v1/groups/{groupId}
```

**Implementado (pieza 2, historias #1 y #2).** `GET /groups/{groupId}` responde `200` con el mismo resumen que la lista (`id`, `name`, `description`, `defaultCurrency`, `status`, `role`, `createdAt`, `updatedAt`). Si el grupo no existe o el actor no es miembro activo, responde `404 GROUP_NOT_FOUND` con el mismo mensaje en los dos casos, para no revelar si el grupo existe. Por ahora `status`, `limit` y `pageToken` se ignoran: la lista devuelve todos los grupos activos del actor.

Solo se devuelven grupos donde el actor tiene una membresía activa. La lista incluye resumen: `id`, `name`, `image`, `defaultCurrency`, `role`, `status`, `updatedAt` y, si procede, un resumen de balance del actor. No incluye gastos ni miembros completos.

## Editar y archivar

```http
PATCH /api/v1/groups/{groupId}
```

```json
{ "name": "Viaje Guatemala 2027", "description": "Junio" }
```

Owner o Administrator cambian el nombre y la descripción del grupo. El cuerpo trae los dos campos (los dos son obligatorios, así que vaciar la descripción es explícito), con las mismas reglas que al crear el grupo: `name` de 1 a 120 caracteres después de recortar espacios, y `description` de hasta 500, o `null` (o vacía) para dejar el grupo sin descripción. Los errores responden `400 VALIDATION_ERROR` con detalle por campo (`required`, `length_1_to_120`, `max_length_500`, `must_be_string`, `must_be_object` o `not_allowed`). Cualquier otro campo, incluida la moneda base, responde `not_allowed`: la moneda base queda fija desde que se crea el grupo.

Quien no es miembro activo recibe `404 GROUP_NOT_FOUND`; Member y ReadOnly reciben `403 PERMISSION_DENIED`. El permiso se revisa antes que el cuerpo, así que esos `404`/`403` llegan aunque el cuerpo sea inválido, y se vuelve a evaluar en la misma escritura. Cada cambio sube la `version` en uno (en la base, no con lo que se leyó antes) y actualiza `updatedAt`. Responde `200` con el grupo actualizado, con el mismo esquema que `GET /groups/{groupId}`.

Por ahora se ignora `If-Match` (no hay `409 STALE_VERSION`): si dos personas editan a la vez, gana la última. La imagen del grupo llega cuando exista almacenamiento de archivos.

```http
POST /api/v1/groups/{groupId}/archive
Idempotency-Key: 5e32a108-0235-49b1-bf72-91960f66a8e8
```

Sin cuerpo. Solo Owner archiva: Administrator, Member y ReadOnly reciben `403 PERMISSION_DENIED`, y quien no es miembro activo, `404 GROUP_NOT_FOUND`. Si algún miembro o exmiembro debe dinero o tiene saldo a favor, responde `409 GROUP_HAS_BALANCES`. Los pagos pendientes no impiden archivar cuando todos los balances están en cero: pasan a `CANCELLED` en la misma operación, con auditoría. En ese caso, el grupo pasa a `ARCHIVED`, sube su `version` y actualiza `updatedAt`; responde `200` con el grupo. Archivar un grupo ya archivado responde `200` sin cambios, incluso si conserva saldos de antes de esta regla. El archivado es irreversible desde la app; restaurar es una operación administrativa documentada. Por ahora se ignora `Idempotency-Key`.

Un grupo archivado conserva sus datos históricos y queda de solo lectura:

- Consultarlo sigue igual (`GET /groups/{groupId}`, `GET /groups/{groupId}/members`), y `GET /groups` lo sigue listando, con `status: "ARCHIVED"`.
- Cualquier operación que lo cambie a él o a sus miembros responde `409 GROUP_ARCHIVED` y no cambia nada: editarlo, invitar por correo, crear un enlace, cambiar un rol, remover a alguien, salir del grupo y aceptar una invitación.
- Sus invitaciones pendientes dejan de aparecer en `GET /invitations`, y sus enlaces responden `404 INVITE_LINK_NOT_FOUND`.

La escritura de archivado aplica solo si los gastos activos y los pagos confirmados siguen siendo los usados en el cálculo. Ante un cambio concurrente, se vuelve a calcular el balance. Si los cambios persisten tras varios intentos, responde `409 STALE_VERSION`. La creación de un gasto comprueba en la misma escritura que el grupo siga activo y el autor conserve una membresía activa con permiso para registrar gastos.

## Miembros e invitaciones

```http
GET /api/v1/groups/{groupId}/members
POST /api/v1/groups/{groupId}/members/invitations
PATCH /api/v1/groups/{groupId}/members/{userId}
DELETE /api/v1/groups/{groupId}/members/{userId}
```

Invitación:

```json
{ "email": "juan@example.com", "role": "MEMBER" }
```

Owner y Administrator pueden invitar. Solo Owner cambia roles o remueve administradores/owners, conforme a la regla de que debe existir al menos un Owner activo. Una remoción desactiva membresía: no borra gastos ni liquidaciones históricas.

Roles permitidos: `OWNER`, `ADMINISTRATOR`, `MEMBER`, `READ_ONLY`. Un `READ_ONLY` no puede realizar mutaciones financieras.

## Perfil de cálculo del grupo

```http
GET /api/v1/groups/{groupId}/calculation-profile
PUT /api/v1/groups/{groupId}/calculation-profile
```

```json
{ "calculationProfileId": "min-transactions-v2" }
```

**Implementado (Fase 2, historia #1).** `GET` responde `200` con el perfil activo del grupo: `id`, `name`, `version` y sus cinco estrategias (`splitStrategy`, `balanceStrategy`, `settlementStrategy`, `currencyStrategy` y `roundingStrategy`), tal como las guarda `calculation_profiles`. Lo puede leer cualquier miembro activo, con cualquier rol y también si el grupo está archivado. Un grupo inexistente o del que no se es miembro devuelve `404 GROUP_NOT_FOUND`. Es de solo lectura, sin migración. **No devuelve fecha de activación:** hoy no se guarda, y guardarla exigiría una migración; se añadirá cuando la historia #3 permita cambiar de perfil. `PUT` sigue pendiente (historia #3).

Especificado para el `PUT`: Owner o Administrator pueden activar un perfil publicado y permitido. La activación afecta gastos futuros; no altera el perfil/resultado almacenado en gastos previos. Perfiles no publicados, inexistentes o incompatibles retornan `422`.

## Errores

| Código | Situación |
|---|---|
| `GROUP_NOT_FOUND` | Grupo inexistente o no visible |
| `GROUP_ARCHIVED` | Mutación no permitida en grupo archivado (`409`) |
| `PERMISSION_DENIED` | Rol insuficiente |
| `GROUP_HAS_BALANCES` | Queda al menos un saldo distinto de cero al archivar (`409`) |
| `STALE_VERSION` | `If-Match` no coincide o los balances siguen cambiando durante el intento de archivar |
| `LAST_OWNER` | Intento de remover o degradar el último Owner |
| `INVALID_CALCULATION_PROFILE` | Perfil no disponible o incompatible |

Crear, editar, archivar, invitar, cambiar rol, remover miembro y activar perfil generan auditoría; los cambios pertinentes emiten eventos de dominio.
