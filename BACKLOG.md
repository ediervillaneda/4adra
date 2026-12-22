# Backlog — Fase 2: motor configurable

> Lo escribe `/backlog` y lo actualiza cada historia que se cierra. Se lee antes de cualquier trabajo (ver `CLAUDE.md` § "Flujo de trabajo"). La historia en curso se detalla en `PLAN.md`.

## Contexto
4adra es la PWA para repartir gastos entre personas invitadas. Las Fases 0 y 1 están completas y publicadas (0.13.x). La Fase 2 hace que cada grupo elija **cómo se calculan** sus repartos, deudas y pagos sugeridos, sin cambiar jamás lo ya registrado, y que admita gastos en varias monedas (`docs/Roadmap.md` § "Fase 2", `docs/checklists/Fase2-MotorConfigurable.md`).

Stack: Cloudflare Worker + Hono + D1 + Better Auth (Google), y PWA en Angular 22 (ver `CLAUDE.md`).

Decisiones caras (tomadas el 2026-12-21):
- **Cambiar de perfil con gastos ya hechos:** cada gasto conserva el cálculo con el que se creó. En un mismo balance conviven gastos calculados con reglas distintas, y lo histórico nunca cambia.
- **Quién activa un perfil:** Owner y Administrator. Todo miembro puede ver el perfil activo.
- **Monedas:** las cinco que ya admite el grupo (COP, USD, EUR, MXN y GTQ).
- **Tasa de cambio:** la escribe la persona al registrar el gasto, sin servicio externo, y queda congelada en el gasto.
- **Balance con varias monedas:** un solo saldo por persona, convertido a la moneda del grupo con la tasa congelada de cada gasto.
- **Moneda base del grupo:** se puede cambiar mientras el grupo no tenga gastos. Con el primer gasto queda fija.
- **Dinero:** decimal exacto, nunca `float`. Los balances nunca se editan a mano.
- **Idioma:** solo español.

## Backlog
1. [x] Como miembro, quiero ver qué reglas de cálculo usa mi grupo (cómo se reparte, cómo se sugieren los pagos, cómo se redondea), para entender de dónde salen mis deudas. *Hecha: `GET /groups/{groupId}/calculation-profile` y la pestaña de reglas, que queda oculta (`rulesTabVisible`) hasta la #3.*
2. [ ] Como miembro, quiero ver en el detalle de un gasto con qué reglas se calculó, para confiar en que no cambiará después. Requires: #1
3. [ ] Como Owner o Administrator, quiero ver los perfiles de cálculo disponibles y activar uno para mi grupo, para elegir cómo se calcula de ahora en adelante, sin tocar los gastos ya registrados. Requires: #1
4. [ ] Como Owner o Administrator, quiero simular otro perfil y ver cómo cambiarían los pagos sugeridos sin aplicarlo, para decidir con datos. Requires: #3
5. [x] Como miembro, quiero repartir un gasto combinando importes fijos y porcentajes, con el resto repartido entre los demás, para casos como "50.000 fijos y lo demás mitad y mitad".
6. [ ] Como miembro, quiero registrar un gasto en otra moneda con la tasa de cambio que escribo, para anotar lo que pagué en un viaje.
7. [ ] Como miembro, quiero que cada gasto conserve la tasa con la que se registró y verla en su detalle, para que un cambio de tasa nunca mueva mis deudas pasadas. Requires: #6
8. [ ] Como miembro, quiero ver el balance del grupo convertido a su moneda cuando hay gastos en varias monedas, para saber cuánto debo. Requires: #6
9. [ ] Como Owner, quiero cambiar la moneda base de mi grupo mientras no tenga gastos, para corregir un error al crearlo.
10. [ ] Como Owner o Administrator, quiero elegir cómo se sugieren los pagos (menos transferencias, menos dinero movido o priorizando a ciertas personas), para adaptarlo a cómo liquida mi grupo. Requires: #3
11. [ ] Como Owner o Administrator, quiero elegir cómo se redondean los repartos, para que cuadren con cómo paga mi grupo. Requires: #3

## Siguiente
La infraestructura (el motor de cálculo, los perfiles) se construye dentro de la primera historia que la necesite, no como historia aparte. Se empieza por la #1 y la #5, que no dependen una de otra; antes de programar cada una, `/story` pide la especificación en `docs/Algorithms.md` (lo exige `docs/DevelopmentGuide.md`).

## Notas
- **Fuera de este backlog:** las alertas y el monitoreo del checklist. Hoy no existe un recálculo que monitorear (el balance se calcula en cada consulta, ADR-020, y `POST /balances/recalculate` está diferido) y no hay un actor de usuario claro. Se retoman aparte, cuando haya algo concreto que vigilar.
- **Contratos:** las historias #3, #4, #6, #9, #10 y #11 agregan o cambian rutas, campos o esquema, y requieren autorización explícita en `/story` (ver `docs/AGENTS.md`).
- **Cambia una regla del roadmap:** la historia #9 permite cambiar la moneda base antes del primer gasto. Hoy `docs/ApiSpecification.md`, `docs/api/Groups.md` y la pantalla de editar grupo la tratan como fija, y habrá que actualizarlos.
- **Anteriores:** las piezas 1 a 4 y las historias de la fase de pruebas (hora del gasto, filtros y agrupación por mes) están cerradas; su detalle vive en `CHANGELOG.md` y en el historial de este archivo (`git log -p BACKLOG.md`).
- **Corregir un pago ya confirmado:** se anula con un pago inverso (ADR-023), como excepción a pagar solo deudas existentes.
- **Balance calculado (ADR-020):** se calcula en cada consulta, sin tabla `balances`; los pagos confirmados entran en ese mismo cálculo.
- **Deuda anotada:** reintentar la creación de un gasto ya guardado puede responder `MEMBER_NOT_ACTIVE` si un participante salió entre los dos intentos.
