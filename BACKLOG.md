# Backlog — Pieza 4: liquidaciones

> Lo escribe `/backlog` y lo actualiza cada historia que se cierra. Se lee antes de cualquier trabajo (ver `CLAUDE.md` § "Flujo de trabajo"). La historia en curso se detalla en `PLAN.md`.

## Contexto
4adra es la PWA para repartir gastos entre personas invitadas. Esta es la pieza 4 de 4 hacia la primera versión funcional: (1) base de la PWA → (2) grupos y miembros → (3) gastos y balances → **(4) liquidaciones**: saldar las deudas de un grupo dentro de 4adra.

Stack: Cloudflare Worker + Hono + D1 + Better Auth (Google), y PWA en Angular 22 (ver `CLAUDE.md`).

Decisiones caras:
- **Estados de un pago:** pendiente → confirmado, rechazado o cancelado. Solo un pago confirmado cambia los balances; nunca modifica gastos.
- **Quién confirma:** el destinatario, un Owner o un Administrator. Quien paga nunca confirma su propio pago, aunque sea Owner o Administrator.
- **Entre quiénes y cuánto:** de cualquier deudor a cualquier acreedor, no solo las transferencias sugeridas; se admiten pagos parciales y nunca uno mayor que la deuda.
- **Exmiembros con saldo:** editar, eliminar o restaurar un gasto puede dar saldo a quien ya salió, así que se admiten pagos con exmiembros; confirma la otra parte (si es quien recibe) o un Owner.
- **Grupos ya archivados con saldo:** se quedan así; no se desarchivan.
- **Moneda:** los pagos van en la moneda base del grupo, sin conversión.
- **Dinero:** decimal exacto, nunca `float`. Los balances nunca se editan a mano.
- **Sin conexión:** la PWA abre sin red, pero no sincroniza cambios hechos offline.
- **Idioma:** solo español.

## Backlog
1. [x] Como miembro, quiero ver quién debe pagarle a quién y cuánto, para saldar con pocas transferencias.
2. [x] Como miembro que debe, quiero registrar un pago, que quede pendiente en el historial y que lo confirmen, para que baje mi deuda. Requiere: #1
3. [x] Como parte de un pago pendiente, quiero cancelarlo o rechazarlo, para descartar uno equivocado. Requiere: #2
4. [x] Como miembro, quiero que nadie salga del grupo ni sea removido mientras su balance no esté en cero, para que no se pierdan deudas. Requiere: #2
5. [x] Como Owner, quiero que un grupo solo se pueda archivar cuando todos sus balances estén en cero, para que no queden deudas congeladas en un grupo de solo lectura. Requiere: #2
6. [x] Como miembro, quiero registrar y ver la hora de cada gasto, para ordenar mejor los gastos de un mismo día. (Fase de pruebas)
7. [x] Como miembro, quiero filtrar la lista de gastos y verla agrupada por mes con filas más claras, para encontrar un gasto sin recorrer todo el historial. (Fase de pruebas) Requiere: #6

## Siguiente
Con la 0.9.0 publicada, empieza la fase de pruebas:
1. Verificación manual en producción con dos cuentas a 400 px (lista en `docs/checklists/Fase1-MVP.md`).
2. Uso real durante un par de semanas, anotando fallos y molestias.
3. Backlog de la siguiente fase (`docs/Roadmap.md`), con lo aprendido.

Pendiente técnico: faltan las pruebas de contrato de liquidaciones.

## Notas
- **Corregir un pago ya confirmado:** queda fuera de este backlog, sin decidir. Los documentos hablan de un "pago compensatorio", pero eso choca con la regla de pagar solo deudas existentes.
- **Contratos:** las historias #4 y #5 cambian el comportamiento de salir, remover y archivar (error nuevo) y requieren autorización en `/story`.
- **Anteriores:** la pieza 3 se publicó en la versión 0.7.0 (historias #1 a #10). Sus historias #11 y #12 son aquí la #4 y la #5. La pieza 2 se publicó en la 0.4.0.
- **Balance calculado (ADR-020):** se calcula en cada consulta, sin tabla `balances`; los pagos confirmados entran en ese mismo cálculo.
- **Deuda anotada:** reintentar la creación de un gasto ya guardado puede responder `MEMBER_NOT_ACTIVE` si un participante salió entre los dos intentos.
