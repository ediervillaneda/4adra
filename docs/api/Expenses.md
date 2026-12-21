# Expenses.md

> **Área:** API / Gastos, repartos y adjuntos  
> **Versión API:** v1

## Crear gasto

```http
POST /api/v1/groups/{groupId}/expenses
Idempotency-Key: 5b76ec1c-1d89-455f-8dfc-f93d5c4b91f2
```

```json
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

El backend determina el perfil activo del grupo, conserva su versión en el gasto, resuelve los importes con la estrategia indicada, congela la tasa y persiste gasto, splits y auditoría en una operación consistente. El balance no se guarda: se calcula al consultarlo (ADR-020).

**Implementado hoy (pieza 3, historia #1):**
- `split.type`: `EQUAL`, `EXACT_AMOUNT` (historia #5), `PERCENTAGE` (historia #6) o `SHARES` (historia #7), en la moneda base del grupo y con tasa 1. Otra moneda, o una tasa distinta de 1, responde `422 CURRENCY_MISMATCH`. `categoryId` es opcional y sale del catálogo de `GET /categories`; uno desconocido responde `400 VALIDATION_ERROR`. En `PATCH`, omitirlo deja el gasto sin categoría.
- Pueden crear gastos Owner, Administrator y Member; ReadOnly recibe `403 PERMISSION_DENIED`, quien no es miembro activo `404 GROUP_NOT_FOUND`, y en un grupo archivado se responde `409 GROUP_ARCHIVED`.
- `title` va de 1 a 120 caracteres y `description` (opcional) hasta 500. `expenseDate` es el día del gasto a las 00:00 Z. `expenseTime` es opcional: la hora "de pared" `HH:MM` (24 h, sin zona horaria), solo para mostrar y ordenar; ausente o `null` es "sin hora" y cualquier otro formato responde `400` con `must_be_hh_mm`. Los gastos anteriores a este campo quedan con `null`.
- `amount` debe ser positivo y tener los decimales de la moneda (COP ninguno; USD, EUR, MXN y GTQ dos). Si no, responde `400 INVALID_AMOUNT`.
- El pagador puede ser cualquier miembro activo (no tiene que ser quien registra el gasto) y puede no estar entre los participantes: en ese caso no recibe ninguna parte. El reparto `EQUAL` va solo entre los participantes enviados.
- Pagador y participantes deben ser miembros activos (`422 MEMBER_NOT_ACTIVE`). Sin participantes o con alguno repetido, responde `400 INVALID_SPLIT`.
- En `EXACT_AMOUNT` cada participante trae `amount`: positivo, con los decimales de la moneda, y la suma exactamente igual al total. Si no, `400 INVALID_SPLIT`. El tipo queda en el gasto (`split_type`); el perfil de cálculo sigue siendo la versión 1.
- En `PERCENTAGE` cada participante trae `percentage`: mayor que cero, hasta dos decimales, y suman 100. Cada parte se redondea con HALF_EVEN a la unidad mínima y la diferencia se ajusta por `UserId` ascendente; la respuesta devuelve `percentage` y `amount`.
- En `CUSTOM` (reparto combinado) cada participante trae `amount` (importe fijo, positivo y con los decimales de la moneda) o `percentage` (mayor que cero, hasta dos decimales), nunca ambos ni ninguno. Se descuentan primero los fijos y los porcentajes, que suman 100, se aplican al saldo con el mismo redondeo y ajuste por `UserId` ascendente que `PERCENTAGE`. Si los fijos superan el total, si no suman el total cuando no hay porcentajes, o si no queda saldo cuando los hay, responde `400 INVALID_SPLIT`. La respuesta devuelve `amount` en todos y `percentage` solo en quienes lo tienen. El perfil de cálculo sigue siendo la versión 1.
- En `SHARES` cada participante trae `shares`, un entero JSON entre 1 y 9 007 199 254 740 991. Si falta o es inválido, responde `400 INVALID_SPLIT`. El importe proporcional se redondea con HALF_EVEN y se ajusta de a una unidad mínima por `UserId` ascendente, sin restar a importes de cero. La respuesta devuelve `shares` y `amount`.
- **Idempotencia:** `Idempotency-Key` es obligatoria y única por usuario. Repetirla con el mismo contenido devuelve el gasto ya creado (`201`, sin crear otro); repetirla con otro contenido responde `409 IDEMPOTENCY_CONFLICT`.
- Si el gasto se eliminó después de crearlo, repetir la creación con la misma `Idempotency-Key` y el mismo contenido devuelve `201` con el gasto en estado `DELETED`. La creación sí ocurrió y responder con un error podría llevar al cliente a registrarlo de nuevo. Un reintento de edición sobre ese gasto devuelve `404 EXPENSE_NOT_FOUND`.
- Responde `201` con el gasto, que incluye `split.participants` con el `amount` de cada uno. El balance se consulta en `GET /groups/{groupId}/balances` (`Balances.md`).

## Tipos de reparto

| Tipo | Datos por participante | Regla |
|---|---|---|
| `EQUAL` | `userId` | Divide en partes iguales y asigna residuales por orden determinista |
| `EXACT_AMOUNT` | `userId`, `amount` | Los importes totalizan el gasto |
| `PERCENTAGE` | `userId`, `percentage` | Los porcentajes totalizan 100 |
| `SHARES` | `userId`, `shares` | Partes enteras, positivas y seguras; se distribuye proporcionalmente |
| `CUSTOM` | `userId` y `amount` (importe fijo) **o** `percentage` (del saldo tras los fijos), nunca los dos | Los fijos no superan el total; con porcentajes, el saldo es mayor que cero y suman 100; sin porcentajes, los fijos suman el total |

El pagador y cada participante deben ser miembros activos. Un gasto tiene un único pagador y monto positivo. Las tasas no se recalculan después de crear el gasto.

## Consultar gastos

```http
GET /api/v1/groups/{groupId}/expenses
GET /api/v1/groups/{groupId}/expenses?status=DELETED
GET /api/v1/groups/{groupId}/expenses/{expenseId}
```

El detalle incluye importe original y convertido, tasa, perfil y versión, splits calculados, autor, fechas, estado y adjuntos autorizados. Ambas listas tienen el mismo formato y se ordenan por `expenseDate` descendente, luego por `expenseTime` descendente (sin hora cuenta como 00:00) y luego por `id` descendente.

- Sin `status` o con `status=ACTIVE`, lista los gastos activos para cualquier miembro activo, incluso de un grupo archivado.
- `status=DELETED` lista solo gastos eliminados. Requiere Owner, Administrator o Member de un grupo activo. ReadOnly recibe `403 PERMISSION_DENIED`, el grupo archivado da `409 GROUP_ARCHIVED` y quien no es miembro activo recibe `404 GROUP_NOT_FOUND`.
- Otro valor de `status` devuelve `400 VALIDATION_ERROR`. Los demás filtros y la paginación siguen reservados para la Fase 3.

## Actualizar, eliminar y restaurar

```http
PATCH /api/v1/groups/{groupId}/expenses/{expenseId}
If-Match: 3
Idempotency-Key: 005d7f6a-29ee-4f6b-a9df-dddcb24fcd57
```

Owner, Administrator y Member pueden editar cualquier gasto activo de un grupo activo. El cuerpo completo es el mismo de `POST`, incluidas las validaciones y los cuatro tipos de reparto. Quien ya figuraba como pagador o participante puede seguir aunque haya salido del grupo. Toda persona nueva debe ser miembro activo.

`If-Match` lleva el entero positivo de `resourceVersion` leído al abrir el gasto, sin comillas. Si falta o es inválido, se responde `400 VALIDATION_ERROR`. Si la versión ya cambió, se responde `409 STALE_VERSION`. La `Idempotency-Key` de edición es obligatoria y única por usuario entre ediciones. Repetir el mismo gasto y contenido devuelve `200` con el gasto actual, aunque la versión enviada sea anterior. Si ese gasto fue eliminado, la repetición devuelve `404 EXPENSE_NOT_FOUND`. Usar la clave con otro gasto o contenido da `409 IDEMPOTENCY_CONFLICT`.

Una edición exitosa devuelve `200` con la versión incrementada, conserva el perfil histórico, el autor y la fecha de creación, y guarda el estado anterior del gasto y del reparto en la misma transacción. El detalle, la lista y los balances reflejan la edición en sus siguientes consultas.

```http
DELETE /api/v1/groups/{groupId}/expenses/{expenseId}
If-Match: 3
```

Owner, Administrator y Member de un grupo activo pueden eliminar cualquier gasto de ese grupo. Se usa la misma validación de `If-Match` que en PATCH. Un gasto activo con otra versión devuelve `409 STALE_VERSION`. D1 comprueba en la escritura que el grupo y la membresía sigan activos, que el rol permita el cambio y que coincida la versión.

La respuesta es `200` con `data: { "deleted": true }` y `meta.requestId`. La primera eliminación establece `DELETED`, aumenta la versión y actualiza `updated_at`. Un reintento autorizado con un `If-Match` válido devuelve la misma confirmación sin modificar el gasto ni duplicar la auditoría, incluso con la versión original. El gasto queda fuera de la lista de activos y los balances, y su detalle y cualquier edición devuelven `404 EXPENSE_NOT_FOUND`. Se conservan el gasto, el reparto y las revisiones.

```http
POST /api/v1/groups/{groupId}/expenses/{expenseId}/restore
If-Match: 4
```

Owner, Administrator y Member de un grupo activo pueden restaurar cualquier gasto eliminado de ese grupo. `If-Match` lleva el entero positivo de `resourceVersion` de la lista de eliminados, sin comillas. La operación no requiere cuerpo ni `Idempotency-Key`.

D1 comprueba en la misma escritura el estado eliminado, la versión, el grupo activo y la membresía activa con el rol autorizado. Al restaurar, el gasto pasa a `ACTIVE`, aumenta su versión y actualiza `updated_at`. Se conserva el reparto aun si quien pagó o participó ya salió del grupo. El gasto vuelve a la lista de activos y a los balances.

La respuesta es `200` con `data: { "restored": true }` y `meta.requestId`. Con permisos vigentes y un encabezado válido, si el gasto ya está activo se devuelve la misma respuesta sin cambios ni un nuevo registro de auditoría. Si se volvió a eliminar después de una restauración, un reintento con la versión anterior devuelve `409 STALE_VERSION`. Un identificador inexistente o de otro grupo devuelve `404 EXPENSE_NOT_FOUND`.

## Adjuntos

```http
POST /api/v1/groups/{groupId}/expenses/{expenseId}/attachments/upload-url
DELETE /api/v1/groups/{groupId}/expenses/{expenseId}/attachments/{attachmentId}
```

La primera ruta recibe nombre, tipo MIME y tamaño esperado; devuelve una URL firmada de 15 minutos de duración y un identificador provisional. Tras cargar, el backend verifica metadatos y vincula el adjunto. Límites por defecto (ADR-011): tipos `image/jpeg`, `image/png`, `image/webp` o `application/pdf`, máximo 10 MB por archivo y 5 adjuntos activos por gasto; los archivos se guardan en R2, no en D1.

## Errores

| Código | Situación |
|---|---|
| `VALIDATION_ERROR` (400) | Cuerpo, encabezados obligatorios o parámetro `status` inválidos |
| `PERMISSION_DENIED` (403) | El actor tiene rol ReadOnly |
| `GROUP_NOT_FOUND` (404) | El actor no es miembro activo del grupo |
| `EXPENSE_NOT_FOUND` | Gasto inexistente o fuera del grupo, o gasto eliminado al consultar el detalle o editar (`404`) |
| `INVALID_SPLIT` (400) | Reparto no totaliza o tiene datos inválidos |
| `INVALID_AMOUNT` (400) | Monto no positivo, decimal inválido o con más decimales que la moneda |
| `MEMBER_NOT_ACTIVE` (422) | Pagador o participante sin membresía activa al crear o al incorporarlo a un gasto existente |
| `CURRENCY_MISMATCH` (422) | Moneda o tasa no permitida |
| `STALE_VERSION` (409) | Versión distinta de la requerida en edición, eliminación o restauración |
| `GROUP_ARCHIVED` (409) | Grupo archivado al solicitar una mutación o la lista de eliminados |
| `IDEMPOTENCY_CONFLICT` (409) | Misma `Idempotency-Key` con otro contenido o, en edición, con otro gasto |

Cada alta, edición, eliminación, restauración o modificación de adjuntos queda auditada y emite el evento de dominio correspondiente.
