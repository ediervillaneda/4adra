# Fase 1 — MVP de gastos compartidos

> Checklist operativo de `docs/Roadmap.md` Fase 1.

## Objetivo

Resolver el flujo principal (grupo → gasto → balance → liquidación) con información financiera confiable, cubriendo Equal, ExactAmount, Percentage y Shares (no `Custom`, diferido a Fase 2 — ver `docs/BusinessRules.md` y `docs/Roadmap.md`).

## Prerrequisitos

- [x] Fase 0 completa (`docs/checklists/Fase0-FundacionTecnica.md`), en particular: arquitectura por capas funcionando de punta a punta, integración en el runtime de Workers con D1 local operativa, CI en verde.

## Checklist

> **Reordenado el 2026-12-21.** Salieron de esta fase cuatro puntos: el `CurrencyConverter` con tasa congelada pasó a la Fase 2 (multi-moneda); el adaptador de adjuntos en R2 pasó a la Fase 3, donde el roadmap ubica los adjuntos; `RoundingStrategy` como estrategia intercambiable pasó a la Fase 2 (hoy el redondeo `HalfEven` ya funciona dentro de `Money`), y `D1MembershipRepository` y `D1BalanceRepository` no se harán, porque las membresías van en `D1GroupRepository` y el balance se calcula en cada consulta (ADR-020).

### Dominio (100 % cobertura exigida por `docs/TestingGuide.md`)

- [x] Value objects: `Money`, `Percentage`, `CurrencyCode`, `Email`, `UserId`, `GroupId`, `ExpenseId` (`docs/domain/Money.md`, `docs/domain/Currency.md`).
- [x] Entidades: `User`, `Group`, `Membership`, `Invitation`, `Expense`, `Split`, `Settlement`, `Balance`, `Category`, `AuditLog` (`docs/DomainModel.md`). — Hechas `User`, `Group`, `Invitation`, `Expense`, `Settlement` y la entrada de auditoría; membresía y reparto son tipos, y el balance se calcula (ADR-020). `Category` es un catálogo fijo del dominio desde 0.11.0 (ADR-022).
- [x] `SplitStrategy`: `Equal`, `ExactAmount`, `Percentage`, `Shares` — con residuales deterministas por `UserId` ascendente (`docs/Algorithms.md`).
- [x] `BalanceCalculator` (estrategia `Classic`): `Σ Pagado = Σ Consumido`, `Σ Balance = 0`, idempotente (`docs/domain/Balance.md`). — `ClassicBalanceStrategy`.
- [x] `SettlementStrategy` con `MinimumTransactions` (greedy determinista) (`docs/Algorithms.md`).
- [x] Errores de dominio específicos: `GroupNotFoundException`, `ExpenseNotFoundException`, `PermissionDeniedException`, `CurrencyMismatchException`, `InvalidSplitException` (`docs/Architecture.md`).

### Casos de uso (Application, ≥95 % cobertura)

- [x] `CreateGroup` (y `ListMyGroups`).
- [x] `GetGroup` y `ListGroupMembers` (solo para miembros activos; si no, `GROUP_NOT_FOUND`).
- [x] `ArchiveGroup` (solo Owner y con todos los balances en cero, incluidos los de exmiembros; archivar de nuevo responde igual. La escritura comprueba los gastos activos y los pagos confirmados del cálculo (pieza 4, historia #5)).
- [x] `InviteMember` (Owner/Administrator; solo correos de la lista de acceso; reinvitar devuelve la pendiente vigente).
- [x] `ListMyInvitations`, `AcceptInvitation`, `DeclineInvitation` (solo el destinatario; una invitación ajena es `INVITATION_NOT_FOUND`; aceptar crea el perfil si falta y no duplica una membresía activa).
- [x] `CreateInviteLink`, `GetInviteLink`, `JoinGroupWithInviteLink` (crear: Owner/Administrator, reemplaza el anterior; unirse: entra como Member, crea el perfil si falta y no duplica una membresía activa).
- [x] `ChangeMemberRole` (solo Owner; el grupo conserva al menos un Owner, `409 LAST_OWNER`).
- [x] `RemoveMember` (Owner; Administrator solo a Member/ReadOnly; nunca a sí mismo). Si el balance es distinto de cero, responde `409 MEMBER_HAS_BALANCE` (pieza 4, historia #4).
- [x] `LeaveGroup` (cualquier rol; el único Owner recibe `409 LAST_OWNER`). Si el balance es distinto de cero, responde `409 MEMBER_HAS_BALANCE` (pieza 4, historia #4).
- [x] `CreateExpense`, `ListExpenses`, `GetExpense` y `UpdateExpense`, con los cuatro tipos de reparto del MVP. La edición requiere `If-Match` e `Idempotency-Key` (pieza 3, historia #8).
- [x] La escritura de `CreateExpense` comprueba que el grupo siga activo y el autor conserve una membresía activa con permiso (pieza 4, historia #5).
- [x] `DeleteExpense` y `RestoreExpense` con `If-Match`, control de permisos y reintento sin efectos al alcanzar el estado solicitado.
- [x] `CalculateBalances`: calculado en cada consulta (ADR-020), sin ciclo `BalanceDirty`; hecho en la historia #3 de la pieza 3.
- [x] `GetSettlementSuggestions` con `MinimumTransactions` sobre los balances actuales, sin persistencia (pieza 4, historia #1).
- [x] Registro, listado y confirmación de pagos pendientes (pieza 4, historia #2).
- [x] Cancelación y rechazo de pagos pendientes, con control de versión, idempotencia y auditoría (pieza 4, historia #3).
- [x] `UpdateProfile` (`GET/PATCH /me`).
- [x] Idempotencia vía `Idempotency-Key` en las mutaciones que la requieren (`docs/Security.md`, `docs/ApiSpecification.md`). — Revisadas todas el 2026-12-21. La exigen las que crean un registro nuevo al repetirse: crear y editar gasto, las cinco acciones de liquidaciones y crear grupo (0.13.0). El resto no la necesita: perfil, editar grupo, cambiar rol, archivar, invitar por correo y unirse con un enlace dejan el mismo resultado al repetirse; salir, remover, aceptar y rechazar una invitación responden `404` o `409` sin repetir el efecto; eliminar y restaurar un gasto se protegen con `If-Match`. Crear un enlace de invitación reemplaza al anterior, y un reintento solo entrega un código nuevo.

### Infraestructura (≥80 % cobertura)

- [x] `D1UserRepository`, `D1AuditLogWriter` (Fase 0).
- [x] `D1GroupRepository` (alta atómica del grupo con su Owner, listado por membresía, consulta de un grupo para un miembro y listado de miembros activos; migración `0003_groups`).
- [x] `D1InvitationRepository` (migración `0004_invitations`; aceptar cierra la invitación y crea la membresía en un solo `db.batch`).
- [x] `D1InviteLinkRepository` (migración `0005_invite_links`; solo el hash del código; reemplazar el enlace anterior y crear el nuevo en un solo `db.batch`).
- [x] `D1ExpenseRepository` guarda el gasto, su reparto y, al editar, la revisión anterior en un solo `db.batch` (migración `0009`).
- [x] `D1SettlementRepository` persiste pagos y aplica transiciones condicionales con auditoría en el mismo batch (migraciones `0010` y `0011`).
- [x] ~~IDs deterministas `{groupId}_{userId}` para `groupMembers` (ADR-010)~~: en D1 lo reemplaza `UNIQUE (group_id, user_id)` en `group_members`.
- [x] `BetterAuthAuthenticationProvider` (sesión por cookie, Google) — Fase 0.
- [x] Índices de `DatabaseSchema.md` creados en las migraciones correspondientes. — Revisado el 2026-12-21 sobre una D1 local con las 15 migraciones: existen los 12 índices con nombre del documento y las restricciones `PRIMARY KEY` y `UNIQUE` de cada tabla.

### Presentation / API (≥70 % cobertura)

- [x] Handlers HTTP delgados para cada ruta del MVP en `docs/api/openapi.yaml` (Auth, Groups, Members, Invitations, Expenses, Balances, Settlements).
- [x] Middleware de autenticación (`Authorization: Bearer`) y de auditoría común. — Sesión por cookie de Better Auth, no `Bearer`.
- [x] Mapeo de errores de dominio a códigos HTTP de `docs/ApiSpecification.md` y `docs/api/*.md`.
- [x] Rate limiting por defecto (60/min mutaciones, 300/min lecturas, 20/min por IP no autenticada — ADR-011). Bindings de Rate Limiting de Workers; el contador es por ubicación.

### PWA (MVP)

- [x] Cancelar y rechazar pagos pendientes desde el historial según los permisos de la API (pieza 4, historia #3), con confirmación en diálogo y actualización de estado.
- [x] Verificar manualmente la cancelación y el rechazo con dos cuentas a 400 px. — Verificado a mano el 2026-12-21.

- [x] Construir las pantallas listadas en `docs/UISpecification.md` § "Fase 1 — MVP" (autenticación/perfil, grupos y miembros, gastos, balances y liquidaciones).
- [x] Autenticación ("Continuar con Google" con el cliente de Better Auth) y perfil.
- [x] Crear y listar grupos (Inicio y `/grupos/nuevo`).
- [x] Ver un grupo y sus miembros con su rol (`/grupos/:groupId`).
- [x] Archivar grupos (confirmación en el detalle, sección "Archivados" en Inicio, detalle de solo lectura).
- [x] Invitar miembro (`/grupos/:groupId/invitar`).
- [x] Aceptar/rechazar invitación (sección "Invitaciones" en Inicio).
- [x] Compartir enlace de invitación (diálogo en el detalle) y unirse con él (`/unirse/:code`), volviendo al enlace después del login.
- [x] Cambiar el rol de un miembro (diálogo "Cambiar rol" en el detalle, solo Owner).
- [x] Remover a un miembro (confirmación en el detalle), y reingreso por invitación o enlace.
- [x] Salir del grupo (confirmación en el detalle, vuelve a Inicio).
- [x] Mostrar el motivo en los diálogos de salida y remoción cuando hay saldo pendiente. Ambos permanecen abiertos (pieza 4, historia #4).
- [x] Mostrar el motivo en el diálogo de archivado si queda algún saldo. El diálogo permanece abierto (pieza 4, historia #5).
- [x] Editar el nombre y la descripción del grupo (`/grupos/:groupId/editar`, Owner y Administrador).
- [x] Crear, listar, consultar y editar gastos con reparto Equal, ExactAmount, Percentage o Shares.
- [x] Eliminar gastos desde el detalle, con confirmación, control de versión y reintento idempotente.
- [x] Listar y restaurar gastos eliminados desde la pestaña Gastos, con control de versión y reintento idempotente.
- [x] Ver balances del grupo.
- [x] Ver sugerencias de liquidación en la pestaña Balances (pieza 4, historia #1).
- [x] Registrar un pago, verlo pendiente y confirmarlo para actualizar balances y sugerencias (pieza 4, historia #2).
- [x] Verificar manualmente el flujo de pago con dos cuentas a 400 px. — Verificado a mano el 2026-12-21.
- [x] Estados sellados `Loading/Content/Empty/Error` en cada pantalla (`docs/CodingStandards.md`). — Auditadas el 2026-12-21. Toda pantalla que carga datos muestra "Cargando…", su error y "Reintentar" (componente `app-load-state` o botón propio): Inicio, Gastos, Balances, Pagos, Gastos eliminados, Detalle del grupo, Detalle del gasto, Editar grupo, Perfil y Unirse por enlace. Excepción: el formulario de gasto al editar muestra su error sin reintento, porque ahí el error suele ser permanente (grupo archivado, solo lectura, gasto inexistente).
- [x] Ningún cálculo financiero implementado en el cliente (solo presentación de lo que devuelve el backend). — "Faltan…/Sobran…" es una ayuda de escritura permitida (ADR-024).

### Pruebas

- [x] Casos de `docs/TestingGuide.md` § "Pruebas de dominio obligatorias" cubiertos para las 4 estrategias de reparto del MVP.
- [x] Pruebas de integración en el runtime de Workers con D1 local (repositorios, autorización por rol, rutas autenticadas, idempotencia y concurrencia).
- [x] Pruebas de contrato contra `docs/api/openapi.yaml`.
- [x] E2E críticos 1–4 de `docs/TestingGuide.md` § "E2E críticos" ejecutados en staging. — No existe staging (`docs/Deployment.md`). Verificados a mano en producción el 2026-12-21; sigue sin existir staging.

## Fase de pruebas (desde 0.9.0)

En producción, con dos cuentas y a 400 px:

- [x] Crear grupo, invitar por enlace y unirse.
- [x] Registrar un gasto con cada tipo de reparto.
- [x] Editar, eliminar y restaurar un gasto, revisando los balances.
- [x] Registrar y confirmar un pago; cancelar uno y rechazar otro.
- [x] Intentar salir y archivar con deuda: ambos se rechazan.
- [x] Saldar todo, dejar un pago pendiente y archivar: el pago queda «Cancelado». — Verificado a mano el 2026-12-21.

## Criterios de salida

- [x] Todos los cálculos de dominio del MVP alcanzan 100 % de cobertura. — El umbral de 100 % se exige en `vitest.config.ts`.
- [x] El flujo grupo → gasto → balance → liquidación funciona en local (`wrangler dev` + D1) y en la prueba de humo de producción. — Recorrido en producción hecho con la 0.12.0.
- [x] Ningún gasto ni liquidación puede crearse, editarse o confirmarse sin pasar por autorización y auditoría. — Revisado en 0.13.0: `writeAuthorization.integration.test.ts`.

## Documentos relacionados

`docs/Roadmap.md` (Fase 1), `docs/DomainModel.md`, `docs/BusinessRules.md`, `docs/Algorithms.md`, `docs/Security.md`, `docs/ApiSpecification.md`, `docs/api/*.md`, `docs/api/openapi.yaml`, `docs/TestingGuide.md`, `docs/Decisions.md` (ADR-010, ADR-011).
