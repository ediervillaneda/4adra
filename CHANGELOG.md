# Changelog

Todos los cambios relevantes de 4adra se registran en este archivo.

El formato sigue [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y el proyecto usa [versionado semántico](https://semver.org/lang/es/). Mientras la versión sea `0.x`, cualquier versión menor puede traer cambios incompatibles.

**Cómo se publica una versión:**
1. Se agrega su sección en este archivo.
2. Se sube la versión en `backend/package.json` y `web/package.json`.
3. Se pasa a `main` con un PR desde `release/<versión>`.
4. Se pushea el tag `v<versión>`. `release.yml` crea el GitHub Release con las notas de esta sección.

Ver `docs/Workflows.md`.

## [Sin publicar]

### Añadido
- Pestaña de reglas (un engranaje) en el detalle del grupo: muestra el perfil de cálculo y, en español, cómo se reparte, cómo se sugieren los pagos y cómo se redondea. Queda oculta hasta que se pueda cambiar de perfil.
- `GET /api/v1/groups/{groupId}/calculation-profile` (solo lectura, sin migración). No devuelve fecha de activación: hoy no se guarda.
- Reparto "Combinado" (`split.type = CUSTOM`): cada participante trae un importe fijo (`amount`) o un porcentaje (`percentage`) del saldo que queda tras los fijos. Los fijos no pueden superar el total; con porcentajes suman 100 sobre ese saldo y el residuo va por `UserId` ascendente. `POST` y `PATCH` de gastos lo aceptan, y la PWA lo ofrece con un desplegable "Importe" / "%" por persona, aviso en vivo de lo que falta y la etiqueta "Importe fijo" en el detalle. Sin migración.

## [0.13.1] - 2026-12-21

### Añadido
- "Reintentar" cuando falla la carga del detalle del grupo, el detalle de un gasto, editar un grupo, tu perfil, unirse con un enlace, los gastos eliminados y las invitaciones de Inicio.

### Cambiado
- Las cargas iniciales de Inicio, Perfil, Crear grupo, Gasto, Detalle del gasto y la barra de la app pasan del constructor a `ngOnInit`. No cambia lo que ves.
- Validación del correo (backend y "Invitar") en tiempo lineal. Acepta y rechaza exactamente los mismos correos.
- Los recortes de ceros en porcentajes y montos y del relleno del código de invitación ya no usan expresiones regulares con retroceso.

### Corregido
- El orden de ids en la huella de idempotencia, en la revisión de balances y en las personas que ya no están en el grupo usa un comparador explícito, sin depender del locale. El orden resultante es el mismo de antes.

### Documentación
- CI local en Forgejo con análisis de SonarQube (ADR-025, `docs/Workflows.md`) y reglas de calidad estática en `docs/CodingStandards.md`.

## [0.13.0] - 2026-12-13

### Añadido
- Al registrar un pago, al elegir quién paga y quién recibe se llena el monto que falta para quedar al día; se puede cambiar.

### Corregido
- La auditoría de gastos se guarda en la misma operación que el cambio, con el id del gasto y sus valores de antes y después; un reintento ya no la duplica.
- Inicio, Gastos y Balances muestran "Cargando…" y, si fallan, el error con "Reintentar".
- "Registrar pago" solo ofrece en "Quién paga" los nombres que puedes registrar.
- Reintentar "crear grupo" con la misma `Idempotency-Key` ya no crea otro grupo (migración `0015`).

## [0.12.0] - 2026-12-13

### Añadido
- Anular un pago confirmado: crea el pago inverso y devuelve la deuda (`POST .../settlements/{settlementId}/void`, ADR-023; migración `0014`).

### Cambiado
- Aviso al guardar un gasto ("Gasto guardado") y al editar un grupo ("Grupo actualizado").
- En la lista de gastos, la categoría se muestra solo como icono junto al título.
- El total del grupo baja a una segunda línea cuando no cabe junto al nombre.
- El enlace "Privacidad" pasa del pie de todas las pantallas a Perfil.
- "Registrar pago" e "Invitar" usan el mismo botón flotante y la misma hoja que "Añadir transacción".

## [0.11.0] - 2026-12-13

### Añadido
- Categoría opcional en cada gasto, de un catálogo fijo de 17 (`GET /categories`, ADR-022; migración `0013`). Se ve en la lista y el detalle y sirve de filtro.

## [0.10.0] - 2026-12-13

### Añadido
- Invitar por nombre: sugiere a las personas de tus otros grupos (`GET /groups/{groupId}/members/contacts`, ADR-021), permite elegir varias y se ofrece como paso opcional al crear un grupo.
- El teclado y el navegador pueden sugerir correos en el campo de invitación.

### Cambiado
- Registrar, ver y editar gastos, editar el grupo e invitar se abren como popup, con el nuevo estilo de hoja.
- "Nuevo gasto" pasa a ser el botón centrado "Añadir transacción".
- "Salir del grupo" y "Archivar grupo" pasan de la pestaña Miembros al popup del grupo.
- Los avisos de resultado salen arriba a la derecha.

## [0.9.4] - 2026-12-13

### Cambiado
- "Invitar a alguien": el botón pasa a "Crear invitación" (la app no envía correo) y, al crearla, "Copiar invitación" copia un mensaje con la dirección de la app y el correo invitado para enviarlo manualmente.

## [0.9.3] - 2026-12-11

### Añadido
- Editar el grupo ahora es un lápiz discreto junto a la descripción (o al nombre, si no tiene descripción) y ya no un botón con texto.
- "Gastos eliminados" pasa de botón a una pestaña con icono de papelera, a la derecha de Miembros. Ya no existe la ruta `/grupos/:id/gastos/eliminados`; restaurar un gasto actualiza el total del encabezado.
- La lista de gastos se agrupa por mes (con el número de gastos de cada mes), tiene filtros (buscar, desde, hasta y miembro) y filas más claras: foto o inicial de quien pagó, fecha con hora y avatares de los participantes.
- Hora opcional en cada gasto (`expenseTime`, `HH:MM`): se escribe al crear o editar (por omisión, la hora actual del dispositivo), se muestra en la lista y el detalle, y ordena los gastos de un mismo día. Los gastos anteriores quedan sin hora. Migración `0012`.

## [0.9.2] - 2026-12-11

### Añadido

- El ícono de la app lleva a Inicio.
- Inicio saluda solo con el primer nombre.
- El detalle del grupo muestra el gasto total, con el código de la moneda, junto al nombre; deja de repetir "Moneda base".

## [0.9.1] - 2026-12-11

### Cambiado

- Identidad visual: el azul reemplaza al verde-azulado (también en logo e íconos) y la tipografía pasa a Schibsted Grotesk.
- Balances dibuja cada saldo desde un eje en cero.
- "Volver al grupo" es una flecha arriba a la izquierda; "Editar" y "Eliminar" de un gasto se ven como botones.
- El detalle del grupo lleva encabezado azul con las pestañas. "Liquidaciones" pasa a llamarse "Pagos" y "Quién paga a quién", "Para quedar al día".
- Gastos muestra la fecha en columna, los grupos muestran su inicial y los botones principales flotan abajo.

### Añadido

- Temas claro y oscuro, con selector en "Mi perfil".

### Quitado

- El aviso "Revisa tu perfil" de Inicio.

## [0.9.0] - 2026-12-11

### Agregado
- Límite de solicitudes (ADR-011): 60 mutaciones y 300 lecturas por minuto y usuario, y 20 por minuto e IP sin sesión. Al superarlo, la API responde `429 RATE_LIMITED`.

### Cambiado
- Al archivar un grupo, sus pagos pendientes se cancelan y quedan auditados. Antes quedaban pendientes sin forma de resolverlos. El diálogo de archivar lo avisa.

## [0.8.0] - 2026-12-11

### Agregado
- «Quién paga a quién» en la pestaña Balances (pieza 4, historia #1). Muestra transferencias sugeridas en moneda base para miembros activos, incluso en grupos archivados.
- Pestaña «Liquidaciones» para registrar pagos pendientes y confirmarlos desde el historial (pieza 4, historia #2). La confirmación aplica el pago a balances y sugerencias. La API valida ambos saldos, exige idempotencia y control de versión en la confirmación, y registra la auditoría junto con el pago (migración `0010`).
- Cancelación y rechazo de pagos pendientes desde el historial (pieza 4, historia #3). El pago se conserva como «Cancelado» o «Rechazado» y los balances y sugerencias conservan sus valores (migración `0011`).

### Cambiado
- Salir de un grupo o remover a un miembro exige que su balance esté en cero (pieza 4, historia #4). La API devuelve `409 MEMBER_HAS_BALANCE` para una deuda o un saldo a favor. Cada diálogo explica el motivo y permanece abierto. La escritura comprueba los gastos activos y los pagos confirmados usados en el cálculo.
- Archivar un grupo exige que todos los balances estén en cero, incluidos los de exmiembros (pieza 4, historia #5). Si queda saldo, la API devuelve `409 GROUP_HAS_BALANCES` y el diálogo explica el motivo y permanece abierto. Al archivar, D1 vuelve a comprobar los gastos activos y los pagos confirmados. Al crear un gasto, D1 verifica que el grupo siga activo y que el autor siga teniendo permiso.

## [0.7.0] - 2026-12-10

### Agregado
- Gastos eliminados (pieza 3, historia #10) para Owner, Administrador y Miembro de grupos activos. La lista acepta `status=DELETED` y la restauración exige `If-Match`. Se conserva el reparto original y el gasto vuelve a los balances.
- Eliminación de gastos (pieza 3, historia #9) con confirmación desde el detalle. `DELETE` exige `If-Match`, admite reintentos autorizados y excluye el gasto de la lista, el detalle y los balances.
- Edición de gastos (pieza 3, historia #8) desde el detalle, con el reparto precargado. La API admite `PATCH` con control de versión e idempotencia y conserva el estado anterior en `expense_revisions` (migración `0009`).
- Reparto por partes (pieza 3, historia #7): "Por partes" en "Nuevo gasto" y número de partes por participante en el detalle. La API admite `split.type: "SHARES"` y la migración `0008` agrega `expense_splits.shares`.
- Reparto por porcentajes (pieza 3, historia #6): "Por porcentajes" en "Nuevo gasto", con lo que falta o sobra para 100, y el porcentaje de cada parte en el detalle. `split.type: "PERCENTAGE"`; migración `0007` (columna `expense_splits.percentage`).
- Reparto por montos exactos (pieza 3, historia #5): en "Nuevo gasto" se elige cómo repartir, se escribe lo que le toca a cada persona y se ve cuánto falta o sobra. La API admite `split.type: "EXACT_AMOUNT"`, sin migración.

## [0.6.0] - 2026-12-10

### Agregado
- Detalle de un gasto (pieza 3, historia #4): al tocarlo en la lista se ve quién pagó y cuánto le toca a cada participante. `GET /api/v1/groups/{groupId}/expenses/{expenseId}`, con `404 EXPENSE_NOT_FOUND`.
- Balance del grupo (pieza 3, historia #3): pestaña "Balances" con lo que pagó y consumió cada uno y quién debe o a quién le deben. `GET /api/v1/groups/{groupId}/balances`, calculado en cada consulta, sin migración (ADR-020).
- Gastos (pieza 3, historia #2): elegir quién pagó y entre quiénes se reparte un gasto en partes iguales. El pagador puede ser cualquier miembro activo y quedar fuera del reparto. Sin cambios de contrato en la API. En "Nuevo gasto", selector "Pagó" y casillas "Se reparte entre"; un `422 MEMBER_NOT_ACTIVE` se muestra junto a las casillas y se quita al cambiar el pagador. Un grupo archivado, eliminado o sin permiso al guardar muestra el motivo junto a "Guardar".

### Corregido
- Los montos de la lista de gastos se veían demasiado pequeños.

## [0.5.0] - 2026-11-18

### Agregado
- Gastos (pieza 3, historia #1): registrar un gasto pagado por uno mismo, repartido en partes iguales entre todos los miembros activos, y verlo en la nueva pestaña "Gastos" del grupo. `POST`/`GET /api/v1/groups/{groupId}/expenses`, con `Idempotency-Key` obligatoria (un reintento no duplica el gasto). COP sin decimales y el resto con dos; el peso o centavo sobrante va por `UserId` ascendente. Perfil de cálculo `default` v1 inmutable, guardado en cada gasto (migración `0006`).
- Login de desarrollo sin Google: `GET /api/auth/dev/entrar[?correo=…]`, solo en local (`DEV_LOGIN_EMAIL` en `.dev.vars` con `BETTER_AUTH_URL` en `http://localhost`) y solo para correos de la lista de acceso.

### Cambiado
- `npm audit` del CI admite excepciones puntuales con fecha de revisión (`.github/audit-exceptions.json`, `docs/Security.md`). La primera es `GHSA-fc5q-39xc-vjpf` (`picomatch`), sin versión corregida y fuera del código del Worker.
- `PLAN.md` deja de versionarse: es el borrador local de la historia en curso (`/story` lo reescribe). `BACKLOG.md` sigue en el repositorio.

## [0.4.1] - 2026-11-16

Solo documentación; la app no cambia.

### Cambiado
- `BACKLOG.md` pasa a la pieza 3 (gastos y balances): 11 historias y sus decisiones caras (moneda base sin conversión, permisos de `Security.md`, sin categorías ni filtros).

## [0.4.0] - 2026-11-16

Cierra la pieza 2 (grupos y miembros): cambiar roles, remover miembros, salir, editar y archivar grupos. Todavía sin gastos (pieza 3).

### Agregado
- **Archivar un grupo** (pieza 2, historia #10):
  - El Owner ve "Archivar grupo" en el detalle, con la confirmación "¿Archivar «…»? No se puede deshacer."; al confirmar vuelve a Inicio. Es irreversible desde la app.
  - Inicio separa los grupos activos de la sección "Archivados", plegada, que solo aparece si hay alguno. Todos los miembros ven ahí el grupo archivado.
  - El detalle de un grupo archivado muestra el aviso "Grupo archivado" con sus datos y sus miembros, sin ninguna acción (editar, invitar, compartir enlace, cambiar rol, remover, salir ni archivar).
  - Las invitaciones pendientes de un grupo archivado dejan de aparecer en Inicio y no se pueden aceptar; sus enlaces dejan de servir.
  - API: `POST /api/v1/groups/{groupId}/archive` (`200` con el grupo, también si ya estaba archivado; `403 PERMISSION_DENIED`; `404 GROUP_NOT_FOUND`). Editar, invitar, crear enlace, cambiar rol, remover, salir y aceptar una invitación responden `409 GROUP_ARCHIVED` en un grupo archivado. Sin migración.
- **Editar el nombre y la descripción del grupo** (pieza 2, historia #9):
  - Owner y Administrador ven "Editar" en el detalle, que abre `/grupos/:groupId/editar` con los datos precargados. Al guardar vuelven al detalle, y los demás miembros ven el cambio en Inicio y en el detalle.
  - Las mismas reglas que al crear el grupo (nombre de 1 a 120 caracteres, descripción de hasta 500); vaciar la descripción deja el grupo sin ella. La moneda base se muestra pero no se puede cambiar.
  - Miembro y Solo lectura no ven "Editar"; si abren la ruta, ven "No tienes permiso para editar este grupo.".
  - API: `PATCH /api/v1/groups/{groupId}` con `{ name, description }` (los dos obligatorios; cualquier otro campo responde `not_allowed`), `400 VALIDATION_ERROR`, `403 PERMISSION_DENIED` y `404 GROUP_NOT_FOUND`. Sin migración.
- **Salir de un grupo** (pieza 2, historia #8):
  - Cualquier miembro ve "Salir del grupo" en el detalle. Tras confirmar "¿Salir de «…»?" vuelve a Inicio, y el grupo deja de aparecer ("Grupo no encontrado" si abre su enlace).
  - El único Propietario no puede salir: ve "El grupo necesita al menos un Propietario." y primero tiene que nombrar a otro, aunque sea la única persona del grupo. La condición va en la misma escritura de D1, para que dos Owners que salen a la vez no dejen el grupo sin ninguno.
  - La membresía queda `REMOVED`, como al ser removido; vuelve con una invitación o un enlace.
  - API: `POST /api/v1/groups/{groupId}/leave`, con `404 GROUP_NOT_FOUND` y `409 LAST_OWNER`. Sin migración.
- **Remover a un miembro** (pieza 2, historia #7):
  - El Owner remueve a cualquier miembro, y el Administrador solo a Miembros y a Solo lectura, desde "Remover" en el detalle del grupo, tras confirmar "¿Remover a «…» del grupo?". Nadie se remueve a sí mismo: para eso estará Salir (#8).
  - La membresía queda `REMOVED`, nunca se borra. La persona deja de ver el grupo en Inicio y en su detalle ("Grupo no encontrado").
  - Si luego acepta una invitación o se une con un enlace, la membresía se reactiva con el rol nuevo y una fecha de ingreso nueva. Antes, ambos caminos respondían "activo" pero dejaban a la persona fuera.
  - El permiso del actor se vuelve a evaluar en la misma escritura de D1.
  - API: `DELETE /api/v1/groups/{groupId}/members/{userId}`, con `403 PERMISSION_DENIED`, `404 GROUP_NOT_FOUND`, `404 MEMBER_NOT_FOUND` y el código nuevo `409 CANNOT_REMOVE_SELF`. Sin migración.
  - PWA: un diálogo de confirmación genérico, que reusarán Salir (#8) y Archivar (#10).
- **Cambiar el rol de un miembro** (pieza 2, historia #6):
  - El Owner ve "Cambiar rol" en cada miembro del detalle del grupo: un diálogo con Propietario, Administrador, Miembro y Solo lectura. Al guardar, la lista muestra el rol nuevo, que rige desde la siguiente acción de esa persona.
  - Un grupo puede tener varios Owners: se puede promover a otro, degradar a otro Owner o degradarse a sí mismo, siempre que quede al menos un Owner activo. Si no, "El grupo necesita al menos un Propietario." y no cambia nada. La condición va en la misma escritura de D1, para que dos cambios simultáneos no la burlen.
  - Un Owner que se degrada deja de ver las opciones de Owner.
  - API: `PATCH /api/v1/groups/{groupId}/members/{userId}`, con `400 VALIDATION_ERROR`, `403 PERMISSION_DENIED`, `404 GROUP_NOT_FOUND`, y los códigos nuevos `404 MEMBER_NOT_FOUND` y `409 LAST_OWNER`. Sin migración.

## [0.3.1] - 2026-11-13

Solo CI; la app no cambia.

### Cambiado
- Backend CI y Web CI ya no se repiten con el push a `main` que deja el merge: el PR ya los validó y el deploy compila por su cuenta.
- Nuevo check "Rama de origen" (`main-pr-source.yml`): a `main` solo entran PR desde `release/*` o `hotfix/*`.

## [0.3.0] - 2026-11-13

Primera entrega de la pieza 2 (grupos y miembros): crear grupos, ver sus miembros e invitar gente por correo o con un enlace. Todavía sin gastos (pieza 3).

### Agregado
- **Crear un grupo y verlo en Inicio** (pieza 2, historia #1):
  - El grupo lleva nombre, descripción opcional y moneda base, preseleccionada con la del perfil.
  - Quien lo crea queda como Owner.
  - Inicio lista los grupos con su rol y su moneda, y tiene un botón flotante "Crear grupo".
  - API: `POST` y `GET /api/v1/groups`. Base de datos: migración `0003_groups`, con las tablas `groups` y `group_members`.
- **Ver un grupo y sus miembros** (pieza 2, historia #2):
  - Cada grupo de Inicio abre su detalle (`/grupos/:groupId`), con nombre, descripción y moneda base.
  - Lista los miembros activos en orden alfabético, con su foto, su nombre y su rol en español, sin correos.
  - Un grupo inexistente o al que no perteneces muestra "Grupo no encontrado", sin revelar si existe.
  - API: `GET /api/v1/groups/{groupId}` y `GET /api/v1/groups/{groupId}/members`, con `404 GROUP_NOT_FOUND`.
- **Invitar a alguien por correo** (pieza 2, historia #3):
  - Owner y Administrator ven "Invitar" en el detalle del grupo (`/grupos/:groupId/invitar`): correo y rol (Administrador, Miembro o Solo lectura).
  - Solo se invitan correos de la lista de acceso. La invitación queda pendiente 7 días; volver a invitar el mismo correo devuelve la misma.
  - Explica el rechazo cuando el correo no está en la lista o ya es de un miembro.
  - API: `POST /api/v1/groups/{groupId}/members/invitations`, con `403 PERMISSION_DENIED`, `409 MEMBER_ALREADY_ACTIVE` y el código nuevo `422 EMAIL_NOT_ALLOWED`. Base de datos: migración `0004_invitations`.
  - Aún no se puede aceptar ni rechazar (historia #4).
- **Ver, aceptar o rechazar invitaciones** (pieza 2, historia #4):
  - Inicio muestra la sección "Invitaciones" con el grupo, quién invita (sin su correo) y el rol ofrecido; solo las pendientes y vigentes dirigidas a tu correo.
  - Aceptar te suma al grupo con ese rol, y el grupo aparece en "Mis grupos". Si ya eras miembro, la invitación se cierra y tu rol no cambia.
  - Rechazar la quita sin sumarte al grupo.
  - Si la invitación ya venció o ya fue respondida, se quita de Inicio y un aviso explica por qué.
  - API: `GET /api/v1/invitations` y `POST /api/v1/invitations/{invitationId}/accept|decline`, con `404 INVITATION_NOT_FOUND` (también para invitaciones ajenas), `409 INVITATION_EXPIRED` y el código nuevo `409 INVITATION_ALREADY_RESPONDED`. Sin migración: el vencimiento se calcula con `expires_at`.
- **Compartir un enlace de invitación** (pieza 2, historia #5):
  - Owner y Administrator ven "Compartir enlace" en el detalle del grupo. El diálogo crea un enlace válido 7 días para varias personas, con "Copiar" y, en el celular, "Compartir" con la hoja nativa. Crear otro deja sin servir el anterior, y el diálogo lo avisa antes.
  - Quien lo abre ve "Te invitan a «…»" y entra como Miembro con "Unirme". Si ya era miembro, conserva su rol. Un enlace vencido o reemplazado muestra un mensaje claro.
  - El login con Google vuelve al enlace (`?volver=`), solo con rutas del mismo origen.
  - Seguridad: solo se guarda el hash SHA-256 del código, y la auditoría lo enmascara.
  - API: `POST /api/v1/groups/{groupId}/members/invite-link`, `GET /api/v1/invite-links/{code}` y `POST /api/v1/invite-links/{code}/join`, con los códigos nuevos `404 INVITE_LINK_NOT_FOUND` y `409 INVITE_LINK_EXPIRED`. Base de datos: migración `0005_invite_links`.

## [0.2.0] - 2026-11-11

Primera versión en Cloudflare: login con Google, acceso solo por invitación y la PWA base. Producción en `https://4adra.edier.me`.

### Agregado
- **PWA en Angular 22** (ADR-019):
  - Login con Google, y aviso cuando el correo no tiene invitación.
  - Inicio, perfil editable (nombre, moneda, idioma y zona horaria) y política de privacidad.
  - Página 404.
  - Instalable en PC y celular, y abre sin conexión.
- **Diseño adaptable:** barra inferior en celular y barra lateral desde 840 px. Pantalla de carga y avisos de "Sin conexión" y de error, con un código de referencia.
- **Logo definitivo:** monograma "4a" sobre una cuadrícula de 2×2, con los íconos de la PWA (192, 512, maskable y Apple) y el favicon. Ver `docs/brand/`.
- **Acceso solo por invitación:** la lista de correos se mantiene a mano en D1 (ADR-018).
- `PATCH /api/v1/me`: valida cada campo. El perfil nuevo arranca con COP, español y `America/Bogota`.
- **Correo de privacidad** `privacidad@edier.me`, verificación del dominio en Google Search Console y app de Google publicada.
- `CHANGELOG.md` y un workflow de release que se dispara al pushear un tag.

### Cambiado
- **Plataforma:** de Firebase a Cloudflare: un Worker con Hono, D1 (SQLite) y Better Auth con Google (ADR-014 a ADR-016). La app y la API comparten el dominio `4adra.edier.me`.
- **Pruebas:** de Jest a Vitest, con `@cloudflare/vitest-plugin`. La integración corre contra D1 local.
- **Sesión:**
  - La cookie renovada se reenvía al navegador.
  - Los tokens OAuth se guardan cifrados.
  - Sin red o con el servidor caído, la sesión queda "no disponible" en vez de cerrarse.
- **CI:** actions actualizadas a Node 24. El lint de OpenAPI pasó a `backend.yml`, y se quitaron el auto-merge de releases y los tags `-rc`.

### Eliminado
- Firebase, la app Android (ADR-017) y sus workflows.
- El código y los planes obsoletos.

### Corregido
- Los fallos de D1 o de Better Auth responden 500, no 401.
- Los errores de OAuth antes de iniciar sesión vuelven a `/entrar` en vez de mostrar una página en inglés.
- El "Cargando…" ya no se queda fijo en las páginas públicas.

## [0.1.0] - 2026-07-15

Andamiaje de la fase 0, sobre Firebase (reemplazado en 0.2.0).

### Agregado
- **Documentación:** arquitectura, dominio, reglas de negocio, algoritmos, seguridad, API (OpenAPI), UI y ADRs.
- **Backend:** `GET /v1/me` de punta a punta, con pruebas unitarias, de integración y de contrato.
- **Git Flow:** CI de backend y web, más un workflow de release (ADR-013).

[Sin publicar]: https://github.com/ediervillaneda/4adra/compare/v0.5.0...HEAD
[0.5.0]: https://github.com/ediervillaneda/4adra/compare/v0.4.1...v0.5.0
[0.4.1]: https://github.com/ediervillaneda/4adra/compare/v0.4.0...v0.4.1
[0.4.0]: https://github.com/ediervillaneda/4adra/compare/v0.3.1...v0.4.0
[0.3.1]: https://github.com/ediervillaneda/4adra/compare/v0.3.0...v0.3.1
[0.3.0]: https://github.com/ediervillaneda/4adra/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/ediervillaneda/4adra/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/ediervillaneda/4adra/tree/f47160d634c36aa0c920b2812f4350c1bd0bd9d6
