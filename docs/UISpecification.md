# UISpecification.md

> **Proyecto:** 4adra
> **Versión:** 1.0
> **Estado:** Draft

## Objetivo

Inventario de pantallas, flujo de navegación y reglas de presentación para la PWA (único cliente, ADR-017), en sus dos disposiciones (celular y PC), cubriendo las seis fases de `docs/Roadmap.md`. Es el puente entre la especificación de dominio/API (que ya existe) y el trabajo real de diseño visual (wireframes, mockups de alta fidelidad, prototipo) que todavía no existe — este documento no reemplaza esos artefactos, los antecede: define *qué* pantallas hacen falta y *qué* muestran, no *cómo* se ven exactamente.

No incluye wireframes ni un sistema de diseño completo (paleta de marca, tipografía, logo) — eso sigue pendiente de decisión (ver "Sistema de diseño" abajo) y de las herramientas de diseño reales (Figma u otra).

## Principios (heredados de `docs/CodingStandards.md` y `docs/AGENTS.md`)

- Ninguna pantalla calcula balances, repartos, liquidaciones ni aplica reglas de negocio: solo presenta lo que devuelve la API (`docs/api/openapi.yaml`) y solicita operaciones.
- Toda pantalla que carga datos remotos modela su estado como uno de cuatro estados sellados: `Loading`, `Content`, `Empty`, `Error`. Este documento asume esos cuatro estados en cada pantalla listada abajo, aunque no siempre se repitan en la tabla.
- El rol mínimo de cada pantalla/acción es el que ya define `docs/Security.md`; la UI oculta o deshabilita acciones no permitidas, pero la autorización real vive en el backend — ocultar un botón no es un control de seguridad.
- Fechas en huso horario del usuario, importes formateados según configuración regional, pero el valor exacto (`Money` como string) nunca se recalcula ni se redondea en el cliente (`docs/domain/Money.md`).
- Sistema de diseño base por decisión de stack (`docs/AGENTS.md`): **Material Design 3 con Angular Material**. Este documento no reinventa eso, construye sobre esa base.
- Una sola app responsive: la disposición cambia según el ancho (punto de corte 840 px, el *expanded* de Material 3), no hay dos implementaciones. La PWA es instalable (manifest + service worker) y en el celular se usa como app a pantalla completa.

- **Sin número de teléfono:** ninguna pantalla pide ni muestra un número de teléfono (decisión del responsable del proyecto). La política de privacidad lo declara y hay una prueba que lo garantiza.
- **Idioma:** la interfaz es solo en español. Todos los textos visibles viven en `web/src/app/shared/texts.ts` (ADR-019).

## Implementado en la pieza 1 (PWA base, 2026-11-11)

| Ruta | Pantalla | Estado |
|---|---|---|
| `/` | Inicio: saludo con el primer nombre del perfil, estado vacío "Tus grupos aparecerán aquí" | Hecho |
| `/entrar` | Login con "Continuar con Google" y mensajes `NOT_INVITED` / error genérico. Con `?volver=<ruta>` (la pone el guard al pedir una ruta privada sin sesión), Google regresa a esa ruta, también al reintentar después de un error; solo se aceptan rutas del mismo origen. Con sesión, `/entrar?volver=` lleva directo a esa ruta | Hecho (`volver`: historia #5) |
| `/perfil` | Mi perfil: nombre, moneda, idioma y zona horaria (`PATCH /me`), foto de Google en solo lectura, cierre de sesión y "Apariencia" (Sistema, Claro u Oscuro) | Hecho |
| `/privacidad` | Política de privacidad (pública, contacto `privacidad@edier.me`; el enlace está solo en Perfil) | Hecho |
| `**` | No encontrado | Hecho |

## Implementado en la pieza 2 (grupos y miembros)

| Ruta | Pantalla | Estado |
|---|---|---|
| `/` | Inicio: sección "Invitaciones" (solo si hay pendientes y vigentes) con una tarjeta por invitación: grupo, "Te invita …" y rol, y botones Aceptar y Rechazar, deshabilitados mientras llega la respuesta. Aceptar quita la tarjeta y recarga los grupos; rechazar la quita. Si la invitación ya venció, ya fue respondida, no está disponible o su grupo fue archivado, se quita y el aviso global explica por qué; otro fallo deja la tarjeta con un error. Si no se pueden cargar las invitaciones, un aviso lo dice. Debajo, la lista "Mis grupos" (nombre, rol y moneda) con botón flotante "Crear grupo", solo con los grupos activos; si no hay grupos activos, el estado vacío con el mismo enlace (con el título "No tienes grupos activos" cuando todos están archivados). Los archivados van aparte, en una sección "Archivados (n)" plegada que solo aparece si hay alguno. Cada grupo enlaza a su detalle | Hecho (historias #1, #2, #4 y #10) |
| `/grupos/nuevo` | Crear grupo: nombre, descripción opcional y moneda base (preseleccionada con la del perfil); errores por campo | Hecho (historia #1) |
| `/grupos/:groupId` | Detalle del grupo: nombre, descripción, moneda base y miembros activos en orden alfabético (foto de Google, nombre y rol en español, sin correos). Estados: cargando, contenido, "Grupo no encontrado" (grupo inexistente o ajeno, con enlace a Inicio) y error genérico. Owner y Administrator ven los botones "Invitar" y "Compartir enlace". "Compartir enlace" abre un diálogo que avisa "Si creas uno nuevo, el anterior deja de servir" y solo crea el enlace al pulsar "Crear enlace" (el código no se puede volver a mostrar). Después muestra la URL con "Copiar" ("Enlace copiado" o "No se pudo copiar…") y, donde el navegador lo permite, "Compartir" con la hoja nativa. El Owner ve "Cambiar rol" en cada miembro: un diálogo con los cuatro roles (el actual preseleccionado) y "Guardar"; al guardar, la pantalla recarga grupo y miembros, así que un Owner que se degrada deja de ver las opciones de Owner. Si el cambio dejaría el grupo sin Propietario, el diálogo muestra "El grupo necesita al menos un Propietario." y sigue abierto. "Remover" aparece en cada miembro que el actor puede sacar (el Owner, a cualquiera; el Administrador, solo a Miembros y Solo lectura) y nunca en la propia fila. Abre una confirmación "¿Remover a «…» del grupo?"; al confirmar, la lista se recarga, y un rechazo del backend se muestra en el mismo diálogo. Si la persona debe dinero o tiene saldo a favor, el diálogo muestra «Para remover a esta persona, primero debe quedar al día.» y sigue abierto. Cualquier miembro ve "Salir del grupo", con la confirmación "¿Salir de «…»?": al confirmar vuelve a Inicio (también si ya no era miembro, porque lo removieron o salió en otra pestaña), y si es el único Propietario el diálogo muestra "El grupo necesita al menos un Propietario." y sigue abierto. Si debe dinero o tiene saldo a favor, el diálogo muestra «Para salir del grupo, primero debes quedar al día.» y sigue abierto. El Owner de un grupo activo ve "Archivar grupo", con la confirmación "¿Archivar «…»? No se puede deshacer…", que avisa de que los pagos pendientes se cancelarán"; al confirmar vuelve a Inicio si el archivado tiene éxito. Si queda algún saldo, el diálogo muestra «Para archivar el grupo, primero todos deben quedar al día.» y sigue abierto. Un grupo archivado muestra el aviso "Grupo archivado" con sus datos y sus miembros, y ninguna acción. Si el grupo se archiva con la pantalla abierta, salir, remover, cambiar rol e invitar muestran "El grupo está archivado."; la edición (también al abrir `/grupos/:id/editar` a mano) muestra "El grupo está archivado: ya no se puede editar." sin el formulario. El encabezado muestra el nombre a la izquierda y, a la derecha (o debajo si no cabe), «Gasto total: COP$ …» (con el código de la moneda), que envía el backend (gastos activos); si no se puede cargar, se omite. La moneda base ya no se repite en el encabezado. Debajo de los datos, pestañas **Gastos**, **Balances**, **Pagos** y **Miembros** (la lista, invitar, compartir enlace, salir y archivar). Gastos lista los gastos activos del más reciente al más antiguo, agrupados por mes (encabezado "Octubre 2026" con su número de gastos: "1 gasto", "17 gastos"). Cada fila muestra la foto o inicial de quien pagó, el título, la fecha (`17 nov 2026`, en UTC) con la hora si el gasto la tiene (`17 nov 2026, 18:45`), "Pagó …" (o "un exmiembro"), el monto en la moneda del grupo (`$ 150.000`, `US$ 33,34`) y, debajo, los avatares de quienes participan (hasta cuatro y "+N"). El botón "Filtros" abre un panel con buscar (título y descripción, sin distinguir mayúsculas ni tildes), "Desde", "Hasta" (días incluidos) y miembro (quien pagó o participa); se aplican todos a la vez, "Limpiar filtros" los quita y "Cerrar" oculta el panel sin quitarlos. Sin coincidencias dice "Ningún gasto coincide con los filtros.". Los filtros se aplican en la PWA y no se guardan; no hay total en dinero por mes ni categorías (llegan en la Fase 3); sin gastos dice "Todavía no hay gastos". Owner, Administrador y Miembro de un grupo activo ven "Nuevo gasto" y, como última pestaña (a la derecha de **Miembros**, solo con el icono de papelera y el nombre accesible "Gastos eliminados"), los gastos eliminados; ambas se ocultan para Solo lectura y en grupos archivados. Las pestañas Gastos y Gastos eliminados cargan su contenido al abrirse, así que Gastos se actualiza al volver a ella. Pestaña **Balances**: por cada persona, "Pagó …" y "Consumió …" en líneas separadas, y su saldo: "Le deben …" (verde), "Debe …" (rojo) o "Al día" (neutro), en el orden de la lista de miembros; quien ya no es miembro y tiene saldo o pagos aparece al final como "un exmiembro". La línea «Pagos: envió $ X · recibió $ Y» aparece cuando hay pagos confirmados. Cuando no hay gastos ni pagos dice «Todavía no hay gastos que repartir». **Pagos** muestra el historial de pagos pendientes, confirmados, cancelados y rechazados | Hecho (pieza 2: historias #2, #3, #5 a #8 y #10; pieza 3: historias #1 y #3; pieza 4: historias #1 a #5) |
| `/grupos/:groupId/gastos/nuevo` | Nuevo gasto: título, monto (sufijo con la moneda del grupo; acepta coma decimal), fecha (hoy por omisión), hora opcional (la hora actual del dispositivo por omisión; se puede borrar) y descripción opcional. "Pagó" (selector con los miembros activos; por omisión, quien lo registra) y "Se reparte entre" (casillas, todos marcados por omisión; el pagador puede quedar fuera). "Cómo se reparte" elige entre "En partes iguales" (por omisión), "Por montos exactos", "Por partes" y "Por porcentajes" (con porcentajes el faltante o sobrante es sobre 100 y el detalle muestra el porcentaje de cada parte); con montos, cada persona marcada tiene su campo y se ve "Faltan …", "Sobran …", "Falta el monto de alguien marcado" o "Reparto completo". Con "Por partes", cada persona marcada tiene un campo inicialmente vacío para un entero positivo, con teclado numérico y etiqueta accesible "Partes de …". No se muestra faltante ni sobrante. Cada tipo conserva sus propios valores. Un reparto que el backend rechaza muestra el motivo junto a las casillas y el mensaje se quita al cambiar los valores. Sin ninguno marcado muestra "Elige al menos una persona." y no envía nada, y si el pagador o alguien del reparto ya no es miembro activo, muestra ese rechazo junto a las casillas (se quita al cambiar quién pagó). Si al guardar el grupo está archivado, ya no existe o el rol no lo permite, el motivo aparece junto a "Guardar". Los rechazos del backend se muestran junto al campo ("Escribe un monto mayor que cero, sin decimales en COP."); un error de red deja el formulario para reintentar con la misma clave de idempotencia, que cambia si se edita algo. Al guardar vuelve al detalle | Hecho (pieza 3, historias #1, #2 y #5 a #7) |
| Pestaña "Gastos eliminados" del detalle del grupo (antes `/grupos/:groupId/gastos/eliminados`, que ya no existe) | Lista de gastos eliminados: título, monto, fecha y quién pagó ("un exmiembro" si ya salió del grupo). "Restaurar" actúa sin confirmación y se deshabilita mientras espera la respuesta. Mientras carga, muestra «Cargando…». Cada botón «Restaurar» incluye el título del gasto en su nombre accesible. Al restaurar, la fila sale de la lista, se anuncia la restauración, el foco pasa al encabezado de la pestaña y el total del encabezado del grupo se vuelve a pedir. Si está vacía, muestra "No hay gastos eliminados." Hay mensajes para fallos de carga y restauración. Disponible para Owner, Administrador y Miembro de un grupo activo | Hecho (pieza 3, historia #10; pestaña con icono en la fase de pruebas) |
| `/grupos/:groupId/gastos/:expenseId` | Detalle de un gasto, al tocarlo en la lista: título, monto, fecha y hora (si la tiene), quién pagó, descripción y "Cuánto le toca a cada uno" en el orden de la lista de miembros (los exmiembros, "un exmiembro", al final). En un reparto por partes, debajo de cada nombre se muestra "1 parte" o el número de partes en plural. Un gasto que no es del grupo dice "Gasto no encontrado"; otros fallos, el error genérico. Siempre con "Volver al grupo". "Editar" y "Eliminar" aparecen para Owner, Administrador y Miembro de un grupo activo. Un gasto eliminado muestra "Gasto no encontrado" al volver a abrir su enlace | Hecho (pieza 3, historias #4, #8 y #9) |
| `/grupos/:groupId/gastos/:expenseId/editar` | "Editar gasto" abre el formulario de "Nuevo gasto" con todos los campos y los valores del reparto precargados. En el selector de pagador y en las casillas de participantes se muestra "un exmiembro" si solo hay uno. Si hay varios, se numeran en el mismo orden estable por identificador ("un exmiembro 1", "un exmiembro 2", etc.). "Guardar" vuelve al detalle y "Cancelar" permite volver sin guardar. Si el gasto cambió, se conserva el formulario y se muestra "Este gasto cambió. Vuelve a abrirlo para ver lo nuevo." | Hecho (pieza 3, historia #8) |
| `/unirse/:code` | Enlace de invitación (requiere sesión; sin ella, pasa por `/entrar?volver=`): "Te invitan a «…»" con el botón "Unirme", que entra como Miembro y abre el grupo. Un enlace inexistente o reemplazado dice "Este enlace ya no sirve…" y uno vencido "Este enlace ya venció…", sin botón | Hecho (historia #5) |
| `/grupos/:groupId/editar` | Editar el grupo: nombre y descripción precargados, y la moneda base solo como lectura ("La moneda base no se puede cambiar."). Al guardar vuelve al detalle; los errores del backend se muestran junto al campo, con los mismos mensajes que al crear. Owner y Administrador ven "Editar" en el detalle; un Miembro o Solo lectura que abre la ruta ve "No tienes permiso para editar este grupo." sin formulario | Hecho (historia #9) |
| `/grupos/:groupId/invitar` | Invitar: campo "Nombre o correo" con sugerencias de personas de otros grupos (ADR-021), selección múltiple y un rol para todos (Miembro por omisión). El botón dice "Invitar a …"; cada rechazo deja a esa persona elegida. Tras invitar ofrece "Copiar invitación" (no se envía correo). Desde el grupo se abre como popup con "Cancelar"; al crear un grupo aparece como paso opcional con "Omitir" | Hecho (historia #3) |

**Categorías.** En el formulario de gasto, un botón con el icono de la categoría ("∅" sin ella) junto a "Título" abre la lista completa; la fila muestra su icono junto al título, el detalle icono y nombre, y "Filtros" permite elegir una (ADR-022).

**Estados y sugerencias.** Inicio, Gastos y Balances muestran "Cargando…" y, ante un fallo, el error con "Reintentar". "Para quedar al día" aparece en Balances. En "Registrar pago", si hay una transferencia sugerida entre quien paga y quien recibe, su monto llena el campo mientras no se escriba otro. "Quién paga" solo lista a quien está usando la app y a los exmiembros (si no hay exmiembros, su nombre va fijo); por un exmiembro, quien no es Owner solo puede ponerse como receptor.

**Popups y avisos (0.10.0).** Desde el detalle del grupo se abren como popup, sin cambiar de pantalla: "Añadir transacción" (botón centrado abajo, en lugar de "Nuevo gasto"), tocar un gasto (el formulario editable "Detalles del gasto" con "Eliminar" y "Guardar"; en solo lectura, el detalle), el botón del grupo junto al nombre (lápiz para quien edita, engranaje para los demás; contiene "Salir del grupo" y, para el Owner, "Archivar grupo", que ya no están en la pestaña Miembros) e "Invitar". Las rutas siguen funcionando por enlace directo. El resultado de una acción (guardar un gasto, editar el grupo, invitar, copiar, restaurar, guardar el perfil) y los errores generales de la API salen como aviso arriba a la derecha; los errores de campo y de formulario se quedan en su sitio. "Registrar pago" (pestaña Pagos) e "Invitar" (pestaña Miembros) usan el mismo botón centrado y la misma hoja.

No existe una pantalla separada de "Completar perfil": el perfil nace con COP, es y America/Bogota, y se edita en `/perfil`. Tampoco existe "Registro": la primera entrada con Google crea la cuenta, siempre que el correo esté en la lista de acceso (ADR-018).

## Sistema de diseño

- **Base:** Material Design 3 con Angular Material.
- **Marca:** colores, tipografía y logo en `docs/brand/README.md`. El color predominante es el azul.
- **Temas:** claro y oscuro. Por omisión se sigue al sistema; en "Mi perfil → Apariencia" se puede fijar "Claro" u "Oscuro". La elección se guarda solo en el dispositivo.
- **Balances:** cada saldo se dibuja desde un eje en cero (debe a la izquierda, le deben a la derecha). El ancho de la barra es relativo al mayor saldo del grupo; es la única conversión a número que hace la pantalla y no produce ningún importe visible. La frase ("Debe", "Le deben", "Al día") acompaña siempre al color.

## Navegación

### Celular, ancho < 840 px (bottom navigation + navegación anidada por grupo)

```text
Splash (verifica sesión)
├── sin sesión → Login → (usuario nuevo) → Completar perfil ─┐
└── con sesión ───────────────────────────────────────────────┤
                                                                ▼
                                    ┌───────────────────────────────────────┐
                                    │           Navegación raíz              │
                                    │  (bottom navigation, 3 pestañas)       │
                                    ├───────────────┬───────────────┬───────┤
                                    │  Mis grupos    │ Notificaciones │ Perfil │
                                    │  (Fase 1)      │   (Fase 3)     │(Fase1) │
                                    └───────┬────────┴───────────────┴───────┘
                                            ▼
                                   Detalle de grupo
                                   (tabs internas: Gastos | Balances | Liquidaciones | Miembros)
                                            │
                        ┌───────────────────┼──────────────────────┐
                        ▼                   ▼                      ▼
                 Detalle de gasto    Sugerencias de liquidación   Miembros e invitaciones
                 Crear/editar gasto  Confirmar liquidación         Invitar miembro
```

FAB (botón flotante) contextual: "Añadir transacción" dentro de la tab Gastos de un grupo; "Crear grupo" dentro de "Mis grupos".

### PC, ancho ≥ 840 px (barra lateral + contenido por grupo)

```text
Login / Completar perfil
        │
        ▼
┌───────────────────────────────────────────────────┐
│  Shell: barra lateral + topbar                     │
│  Sidebar: Mis grupos · Notificaciones (Fase 3) ·    │
│           Perfil                                    │
└───────────────────────┬─────────────────────────────┘
                         ▼
                Detalle de grupo
                (tabs horizontales: Gastos | Balances | Liquidaciones | Miembros | Ajustes)
                         │
        ┌────────────────┼───────────────────────┐
        ▼                ▼                       ▼
 Tabla de gastos   Sugerencias de liquidación   Miembros e invitaciones
 (filtros, búsqueda) Confirmar liquidación        Perfil de cálculo (Fase 2)
```

Diferencia principal entre disposiciones: en PC, tabla/lista densa con filtros visibles (más espacio horizontal); en celular, tarjetas apilables con filtros en un panel colapsable. Son los mismos componentes de datos y consumen los mismos endpoints (`GET /groups/{groupId}/expenses?...`).

## Inventario de pantallas

Convención de columnas: **Estados** asume siempre `Loading/Content/Empty/Error` salvo que se indique otra cosa; **Rol mínimo** según la matriz de `docs/Security.md`; **Datos** referencia la operación de `docs/api/openapi.yaml`.

### Fase 1 — MVP

#### Autenticación y perfil

| Pantalla | Estados particulares | Datos | Rol mínimo | Acciones principales |
|---|---|---|---|---|
| Splash | Verificando sesión (sin `Empty`) | `GET /api/auth/get-session` + `GET /me` | Ninguno | Redirige a Login o a Mis grupos |
| Login | `Error` si Google rechaza o se cancela el consentimiento | Better Auth: `POST /api/auth/sign-in/social` (`provider: google`) | Ninguno | "Continuar con Google" (único botón; no hay registro aparte: la primera vez crea la cuenta) |
| Completar perfil | Sin `Empty` | `PATCH /me` | Usuario autenticado | Definir nombre, moneda preferida, idioma, zona horaria |
| Mi perfil | — | `GET /me` | Usuario autenticado | Editar perfil, cerrar sesión |

**Decidido (ADR-016):** el único proveedor es Google vía Better Auth; no hay pantalla de Registro ni de recuperación de contraseña. Un enlace mágico por correo podría agregarse después como cambio aditivo.

#### Grupos y miembros

| Pantalla | Estados particulares | Datos | Rol mínimo | Acciones principales |
|---|---|---|---|---|
| Mis grupos (lista) | `Empty` = sin grupos todavía | `GET /groups` | Usuario autenticado | Ver grupos, ir a Crear grupo |
| Crear grupo | — | `POST /groups` | Usuario autenticado (queda Owner) | Nombre, moneda base, perfil de cálculo |
| Detalle de grupo | — | `GET /groups/{groupId}` | Miembro activo | Navega a Gastos/Balances/Liquidaciones/Miembros/Reglas |
| Editar grupo (`/grupos/:groupId/editar`) | Member/ReadOnly: "No tienes permiso para editar este grupo." sin formulario | `PATCH /groups/{groupId}` | Owner, Administrator | Editar nombre y descripción; la moneda base solo se muestra (la imagen llega con R2) |
| Archivar grupo (confirmación en el detalle) | Si queda saldo, muestra el motivo y el diálogo sigue abierto | `POST /groups/{groupId}/archive` | Owner | Confirmar archivado (irreversible desde la app); el grupo pasa a "Archivados" en Inicio y su detalle queda de solo lectura |
| Miembros del grupo | `Empty` improbable (siempre ≥1) | `GET /groups/{groupId}/members` | Miembro activo | Ver roles; invitar (Owner/Administrator); cambiar rol (Owner); remover (Owner; Administrator solo a Member/ReadOnly) |
| Invitar miembro | — | `POST /groups/{groupId}/members/invitations` | Owner, Administrator | Correo + rol |
| Remover miembro (confirmación en el detalle) | `MEMBER_HAS_BALANCE`, `MEMBER_NOT_FOUND`, `PERMISSION_DENIED` o `CANNOT_REMOVE_SELF`: mensaje en el diálogo, sigue abierto | `DELETE /groups/{groupId}/members/{userId}` | Owner; Administrator solo a Member/ReadOnly; nunca a sí mismo; balance en cero | Confirmar remoción |
| Cambiar rol (diálogo en el detalle) | `LAST_OWNER`/`MEMBER_NOT_FOUND`: mensaje en el diálogo, sigue abierto | `PATCH /groups/{groupId}/members/{userId}` | Owner | Elegir uno de los cuatro roles y guardar |
| Compartir enlace (diálogo en el detalle) | Antes de crear: aviso de reemplazo | `POST /groups/{groupId}/members/invite-link` | Owner, Administrator | Crear enlace, copiar, compartir |
| Unirse con enlace (`/unirse/:code`) | Enlace vencido o que ya no sirve: mensaje sin botón | `GET /invite-links/{code}`, `POST /invite-links/{code}/join` | Usuario autenticado en la lista de acceso | Unirme |
| Invitación recibida (tarjeta en Inicio) | Sin invitaciones: la sección no aparece | `GET /invitations`, `POST /invitations/{id}/accept\|decline` | Destinatario de la invitación | Aceptar / rechazar |
| Salir del grupo (confirmación en el detalle) | `LAST_OWNER` o `MEMBER_HAS_BALANCE`: mensaje en el diálogo, sigue abierto | `POST /groups/{groupId}/leave` | Miembro activo, no único Owner, balance en cero | Confirmar salida y volver a Inicio |

#### Gastos

| Pantalla | Estados particulares | Datos | Rol mínimo | Acciones principales |
|---|---|---|---|---|
| Lista de gastos | `Empty` = grupo sin gastos; filtros por categoría/pagador/fecha | `GET /groups/{groupId}/expenses` | Miembro activo | Ver, filtrar, ir a Crear/Detalle |
| Detalle de gasto | — | `GET /groups/{groupId}/expenses/{expenseId}` | Miembro activo | Editar y eliminar según el rol y el estado del grupo |
| Crear gasto | Validación de reparto en vivo (suma exacta) antes de enviar | `POST /groups/{groupId}/expenses` | Miembro activo | Título, monto, moneda, pagador, tipo de reparto (`Equal/ExactAmount/Percentage/Shares/Custom`; `Custom` se llama "Combinado") |
| Editar gasto | igual que Crear | `PATCH /groups/{groupId}/expenses/{expenseId}` | Owner, Administrador y Miembro de un grupo activo | Formulario completo precargado, con control de versión al guardar |
| Eliminar gasto (confirmación) | — | `DELETE /groups/{groupId}/expenses/{expenseId}` | Owner, Administrador y Miembro de un grupo activo | El diálogo explica que el gasto sale de la lista y deja de contar en los balances. Cancelar no envía una solicitud. Confirmar vuelve al grupo si el borrado tiene éxito. Si cambió la versión, el diálogo muestra «Este gasto cambió. Vuelve a abrirlo para ver lo nuevo.» |
| Gastos eliminados | Lista vacía, error de carga o error de restauración por fila | `GET /groups/{groupId}/expenses?status=DELETED`, `POST /groups/{groupId}/expenses/{expenseId}/restore` | Owner, Administrador y Miembro de un grupo activo | Restaurar sin confirmación. La fila sale de la lista y el usuario permanece en la pantalla |

#### Balances y liquidaciones

| Pantalla | Estados particulares | Datos | Rol mínimo | Acciones principales |
|---|---|---|---|---|
| Balances del grupo | `Empty` = grupo sin actividad (todo en cero) | `GET /groups/{groupId}/balances` | Miembro activo | Ver posición de cada miembro |
| Para quedar al día (debajo de la lista en la pestaña Balances) | Carga, error y «No hay nada que saldar» cuando la lista está vacía | `GET /groups/{groupId}/settlement-suggestions` | Miembro activo, incluso ReadOnly y en grupos archivados | Leer cada transferencia, p. ej. «Juan le paga a Ana $ 50.000» |
| Registrar pago | Diálogo con error junto a la acción si la API rechaza el pago | `POST /groups/{groupId}/settlements` | Grupo activo. Quien paga o, para un exmiembro deudor, quien recibe o un Owner | Elegir quién paga y quién recibe, escribir monto en moneda base y nota opcional |
| Confirmar pago | Diálogo de confirmación con mensaje explicativo si cambió la deuda u ocurre otro rechazo | `POST .../settlements/{id}/confirm` | Quien recibe, Owner o Administrator, excepto quien paga, según `canConfirm` | Confirmar y actualizar el estado de la fila |
| Cancelar pago | Diálogo «Cancelar pago» con «Volver» para salir | `POST .../settlements/{id}/cancel` | Según `canCancel` | Mostrar «Cancelado» en la fila |
| Rechazar pago | Diálogo «Rechazar pago» con «Volver» para salir | `POST .../settlements/{id}/reject` | Según `canReject` | Mostrar «Rechazado» en la fila |
| Anular pago | Diálogo «Anular pago» que avisa de que la deuda vuelve | `POST .../settlements/{id}/void` | Según `canVoid` (quienes pueden confirmar) | El original queda «Anulado» y aparece su «Anulación» |
| Historial de liquidaciones | Carga, historial vacío y botón «Reintentar» solo si falla la carga | `GET /groups/{groupId}/settlements` | Miembro activo, incluso Solo lectura y grupos archivados | Ver quién pagó a quién, monto, fecha local del registro, nota y estado «Pendiente», «Confirmado», «Cancelado» o «Rechazado» |

Balances, sugerencias, historial y formulario de pago comparten las etiquetas de quienes ya no son miembros activos. Se usa «un exmiembro» si hay una sola persona y se numera por `UserId` ascendente si hay varias. Se cuenta a todos los exmiembros que aparecen en la respuesta de balances o en un pago, incluso si solo figuran en un pago pendiente. El formulario ofrece a los miembros activos y a quienes aparecen en balances. Las frases de cada transferencia pueden ocupar varias líneas en celular.

El historial se recarga al registrar un pago y cuando la API rechaza una confirmación, cancelación o rechazo. Si el servidor devuelve `STALE_VERSION` o `INVALID_SETTLEMENT_STATE`, el diálogo se cierra y el historial muestra el mensaje de error. Para los demás errores, el diálogo sigue abierto y muestra el mensaje. Si falla la recarga después de registrar, el pago recién guardado sigue visible y «Registrar pago» queda deshabilitado hasta que se pueda volver a cargar el historial.

### Fase 2 — Motor configurable

| Pantalla | Estados particulares | Datos | Rol mínimo | Acciones principales |
|---|---|---|---|---|
| Perfil de cálculo del grupo | Cargando, error con "Reintentar" | `GET /groups/{groupId}/calculation-profile`, `GET /calculation-profiles` | Miembro activo (ver) / Owner, Administrator (activar) | Ver perfil activo, activar uno nuevo |

**Pestaña de reglas (Fase 2, historia #1) — construida pero oculta.** Es un engranaje (`settings`), sin texto, igual que la papelera; su nombre accesible es "Reglas". Hoy no se muestra (interruptor `rulesTabVisible` en el detalle del grupo): todos los grupos tienen el mismo perfil y no hay nada que cambiar. Se mostrará con la historia #3 (activar un perfil). Cuando se muestre, irá en el detalle del grupo después de "Miembros" y antes de la papelera, y la ven todos los miembros, también en un grupo archivado. Muestra el nombre y la versión del perfil y tres reglas en español llano: cómo se reparte (por defecto en partes iguales; cada gasto puede usar otro reparto), cómo se sugieren los pagos (con las menos transferencias posibles) y cómo se redondea (al par más cercano). Es de solo lectura; activar otro perfil llega con la historia #3. Carga al abrir la pestaña y, si falla, muestra el error con "Reintentar".
| Simular perfil (comparar estrategias) | No persiste nada | `GET .../settlement-suggestions?profileId=...` | Owner, Administrator | Comparar resultado sin aplicar |
| Reparto Custom ("Combinado", opción en Crear/Editar gasto) | Cálculo en vivo; error si no cuadra | mismo endpoint de gastos, `split.type = CUSTOM` | Cualquier Member | Combinar importes fijos + porcentajes + residuo |

**Reparto "Combinado" (Fase 2, historia #5).** Es una opción más de "Cómo se reparte". Cada persona marcada tiene un desplegable "Importe" / "%" (por defecto "Importe") y un campo del tipo elegido; cambiar el desplegable vacía el campo. El aviso en vivo descuenta primero los importes fijos: "Faltan $ X por repartir" o "Sobran $ X" mientras los fijos no cuadran, y con porcentajes pasa a "Faltan N % por repartir", "Sobran N %" o "Reparto completo"; si los fijos ya suman el total, "No queda nada por repartir con porcentajes". En el detalle del gasto, quien tiene un importe fijo lleva la etiqueta "Importe fijo" y quien tiene porcentaje, su porcentaje. Editar un gasto combinado carga el tipo y el valor de cada persona.

### Fase 3 — Colaboración y experiencia

| Pantalla | Estados particulares | Datos | Rol mínimo | Acciones principales |
|---|---|---|---|---|
| Adjuntos del gasto | `Empty` = sin adjuntos | `POST .../attachments/upload-url` + descarga por URL firmada | Cualquier Member | Subir, ver, eliminar adjunto |
| Comentarios del gasto | Pendiente de especificar backend (ver `docs/checklists/Fase3-ColaboracionExperiencia.md`) | — | — | Comentar, ver hilo |
| Centro de notificaciones | `Empty` = sin notificaciones | Pendiente de especificar backend (mismo checklist) | Usuario autenticado | Ver, marcar como leída |
| Dashboard de grupo | `Empty` = sin actividad suficiente | Agregaciones sobre gastos/balances ya existentes | Miembro activo | Resumen por categoría/periodo |
| Categorías (catálogo) | — | `GET /categories` | Cualquier usuario autenticado | Elegir categoría al crear/editar gasto (catálogo global, no editable por el usuario) |
| Modo offline (indicador + cola de reintentos) | Estado adicional: `Offline` | Definido por especificar (ver checklist Fase 3) | — | Ver qué queda pendiente de sincronizar |

### Fase 4 — Reportes y administración

| Pantalla | Estados particulares | Datos | Rol mínimo | Acciones principales |
|---|---|---|---|---|
| Solicitar reporte | — | `POST /groups/{groupId}/reports` | Owner, Administrator (todos los tipos); Member/ReadOnly según política del grupo | Elegir tipo, formato, filtros |
| Lista de reportes | Estados del reporte: `QUEUED/PROCESSING/COMPLETED/FAILED/EXPIRED` | `GET /groups/{groupId}/reports` | igual que arriba | Ver estado, descargar |
| Descarga de reporte | — | `POST .../reports/{id}/download-url` | igual que arriba | Abrir/descargar archivo (URL firmada, 15 min) |
| Panel administrativo del grupo | — | Archivar grupo, exportaciones, auditoría | Owner (principalmente) | Acciones administrativas auditadas |

### Fase 5 — Capacidades avanzadas

| Pantalla | Estados particulares | Datos | Rol mínimo | Acciones principales |
|---|---|---|---|---|
| Captura de recibo (OCR) | Estado adicional: `Processing` (OCR en curso) | Por especificar | Cualquier Member | Fotografiar/subir recibo |
| Revisión de gasto sugerido por OCR | — | Por especificar | Cualquier Member | Confirmar o descartar antes de persistir (revisión humana obligatoria, `docs/Roadmap.md`) |
| Presupuestos y alertas | — | Por especificar | Miembro activo | Definir límite, ver alerta (no vinculante) |
| Simulación de reparto | No persiste nada | Por especificar | Miembro activo | Probar un reparto sin crear el gasto real |

Todas las pantallas de Fase 5 están marcadas "por especificar" a propósito: `docs/checklists/Fase5-CapacidadesAvanzadas.md` exige especificación completa (entidades, endpoints, reglas) antes de programarse, y eso todavía no existe.

## Reglas transversales

- **Confirmaciones destructivas o irreversibles** (archivar grupo, eliminar gasto, confirmar liquidación) siempre muestran un diálogo de confirmación explícito con el efecto descrito en palabras simples, no solo un botón de doble clic accidental.
- **Errores de dominio** (`docs/ApiSpecification.md` y `docs/api/*.md`) se traducen a mensajes en español entendibles por el usuario final, no se muestra el `code` técnico crudo (`INVALID_SPLIT`, etc.) salvo en un detalle expandible para soporte.
- **Formato de moneda:** símbolo + código ISO cuando hay ambigüedad de moneda dentro de un mismo grupo multi-moneda (`docs/domain/Currency.md`).
- **Accesibilidad mínima (Fase 3):** contraste AA, tamaños de fuente escalables, etiquetas para lectores de pantalla en toda acción destructiva o de navegación principal.
- **Ningún flujo permite editar un balance directamente** — ni siquiera como campo de "solo lectura editable"; la única forma de cambiar un balance es a través de un gasto, split o liquidación (`docs/BusinessRules.md`).

## Documentos relacionados

`docs/Roadmap.md`, `docs/checklists/*.md`, `docs/Security.md` (matriz de roles), `docs/api/openapi.yaml` (contrato exacto de cada pantalla), `docs/CodingStandards.md` (estados sellados, reglas de la PWA), `docs/domain/Money.md`, `docs/domain/Currency.md`, `docs/BusinessRules.md`.

## Pendiente fuera de este documento

- Wireframes/mockups visuales reales (herramienta de diseño externa, por ejemplo Figma) — este documento da la lista de pantallas y su contenido, no el layout pixel a pixel.
- Decisión de marca (logo, paleta definitiva, tipografía) — ver "Sistema de diseño" arriba.
- Especificación de backend de comentarios, notificaciones, offline y todo lo de Fase 5 (ya rastreado en sus checklists respectivos).
