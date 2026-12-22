# Roadmap.md

> **Proyecto:** 4adra  
> **Versión:** 1.0  
> **Estado:** Draft  
> **Última revisión:** 2026-12-21 (versión publicada 0.13.0)

## Objetivo

Presenta una evolución por etapas. El roadmap orienta la priorización, pero no sustituye una especificación funcional ni compromete fechas. Cada etapa se inicia cuando los criterios de entrada y dependencias estén resueltos.

## Estado actual

Con la 0.9.0 el MVP quedó funcional de punta a punta. Las Fases 0 y 1 están completas: la verificación manual en producción con dos cuentas se hizo el 2026-12-21. La Fase 2 empezó el 2026-12-21, con su backlog en `BACKLOG.md`. La 0.13.0 es la última publicada. Los checklists por fase (`docs/checklists/`) llevan el detalle.

| Fase | Estado | Resumen |
|---|---|---|
| 0. Fundación técnica | **Completa** (47 de 47 puntos) | El login con Google desde la PWA se verificó en producción el 2026-12-21. |
| 1. MVP | **Completa** (76 de 76 puntos) | Todo verificado a mano el 2026-12-21. El redondeo `HalfEven` como estrategia intercambiable pasó a la Fase 2. |
| 2. Motor configurable | En curso (2 de 28) | Hay cimientos: la tabla `calculation_profiles` inmutable, el perfil `default` v1 guardado en cada grupo y gasto, y las interfaces de balance y liquidación con una implementación cada una. Faltan el `CalculationEngine`, los perfiles, `Custom`, multi-moneda y las pantallas. Absorbe el `CurrencyConverter` y el `RoundingStrategy` de la Fase 1. La historia #1 construyó `GET /groups/{groupId}/calculation-profile` y la pestaña de reglas (un engranaje, oculta hasta la historia #3). |
| 3. Colaboración | Sin empezar (0 de 24), con adelantos | Ya hay filtros y búsqueda, y categorías como catálogo fijo. |
| 4. Reportes | Sin empezar (0 de 14), con un adelanto | El límite de solicitudes ya existe. |
| 5. Avanzadas | Sin empezar (0 de 10) | — |

**Siguiente:** las historias de la Fase 2 en el orden de `BACKLOG.md` (la #1, "Reglas", está en curso), anotando los fallos que salgan del uso real.

## Principios de priorización

- Primero exactitud financiera, seguridad y trazabilidad; después conveniencia y automatización.
- No adelantar funcionalidades que requieran cambiar datos históricos o debilitar permisos.
- Medir adopción y calidad antes de ampliar alcance.
- Cada incremento debe mantener clientes compatibles, pruebas automatizadas y observabilidad.

## Fase 0 — Fundación técnica

**Objetivo:** disponer de una base segura y repetible para desarrollo.

- Repositorio, configuración de entornos y CI.
- Cloudflare Worker (Hono) con D1 y Better Auth (Google); `wrangler dev` y pruebas de integración en el runtime de Workers.
- Clean Architecture, inyección de dependencias, manejo de errores y auditoría base.
- Documentación inicial, convenciones, pruebas de dominio y pipeline de despliegue (`deploy-cloudflare.yml`, `https://4adra.edier.me`).
- Scaffold de la PWA Angular (manifest, service worker, login con Google, perfil): subproyecto 2 de la migración a Cloudflare.
- CI local en el Forgejo de casa con análisis de SonarQube sobre `develop` (ADR-025), además del CI de GitHub.

**Cliente único:** la PWA responsive reemplaza a la app Android nativa, que queda descartada (ADR-017). Reabrirla exigiría un ADR nuevo.

**Salida:** backend y PWA pueden autenticarse en local; el pipeline ejecuta formato, tipos, pruebas, migraciones D1 e integración en el runtime de Workers.

**Estado:** completa. El login con Google desde la PWA se verificó en producción el 2026-12-21.

## Fase 1 — MVP de gastos compartidos

**Objetivo:** resolver el flujo principal con información financiera confiable.

- Perfil de usuario y grupos.
- Membresías, roles Owner/Administrator/Member/ReadOnly e invitaciones.
- Gastos de un pagador con repartos Equal, ExactAmount, Percentage y Shares.
- Balance por grupo, soft delete, auditoría y recálculo idempotente.
- Salir de un grupo, remover a un miembro y archivar un grupo solo con los balances correspondientes en cero.
- Sugerencias de liquidación con estrategia predeterminada. Incluye registrar, confirmar, cancelar y rechazar pagos (publicado en 0.8.0) y anular un pago confirmado con un pago inverso (0.12.0, ADR-023).
- Salir, remover y archivar exigen balance en cero, y archivar cancela los pagos pendientes (0.8.0 y 0.9.0).
- Invitar por correo, por enlace y por contactos de otros grupos (0.3.0 y 0.10.0).
- PWA (PC y celular): crear/listar gastos, ver balances y grupos.

**Criterios de salida:** todos los cálculos de dominio alcanzan cobertura completa; el flujo grupo → gasto → balance → liquidación funciona en local (`wrangler dev` + D1) y en la prueba de humo de producción.

**Estado:** completa y publicada (0.9.0 la completó; la 0.13.0 es la última versión), con la verificación manual hecha el 2026-12-21. Cada grupo trabaja en una sola moneda, la base, sin conversión. Se adelantaron de fases posteriores la hora del gasto, la lista agrupada por mes con filtros y búsqueda (0.9.3), las categorías como catálogo fijo (0.11.0) y los temas claro y oscuro (0.9.1).

## Fase 2 — Motor configurable y operación robusta

**Objetivo:** diferenciar el producto con cálculos extensibles y reproducibles.

- `CalculationEngine`, registro de estrategias y `CalculationProfile` versionado.
- Reparto `Custom` (combinación de importes fijos, porcentajes y residuo), no incluido en el MVP de Fase 1. Hecho en la Fase 2 (historia #5), con la base de los porcentajes fija en el saldo tras los fijos.
- Perfiles por grupo, conservación de versión en gastos y pruebas doradas históricas.
- Redondeo determinista, manejo de residuales y múltiples monedas con tasa congelada.
- Estrategias adicionales de liquidación, además de `MinimumTransactions` (que ya es la predeterminada desde la Fase 1): `PriorityBased` y extensiones aprobadas.
- Idempotencia HTTP, control de concurrencia, monitoreo y alertas. (Adelantado: idempotencia en gastos, liquidaciones y crear grupo, con control de versión por `If-Match` en gastos. Falta revisar el resto de mutaciones.)

**Criterios de salida:** activar un perfil nuevo no altera resultados históricos y toda estrategia publicada es determinista, pura y documentada.

**Estado (revisado el 2026-12-21):** sin empezar, pero con cimientos.

- **Ya existe:** la tabla `calculation_profiles` con su inmutabilidad (migración `0006`); cada grupo y cada gasto guardan el id y la versión de su perfil, hoy siempre `default` v1; `BalanceStrategy` y `SettlementStrategy` como interfaces inyectadas (`Classic` y `MinimumTransactions`); cuatro repartos (`Equal`, `ExactAmount`, `Percentage`, `Shares`); redondeo `HALF_EVEN` dentro de `Money`; idempotencia en gastos, liquidaciones y crear grupo; y `If-Match` al confirmar pagos.
- **No existe:** el `CalculationEngine` ni un registro de estrategias (el reparto se elige con un `if` por `split.type`); la entidad `CalculationProfile` y su publicación; las rutas de perfiles, la simulación con `profileId` y las pantallas (están especificadas en `UISpecification.md`); multi-moneda con tasa congelada (hoy `NewExpense` solo admite la moneda del grupo y `exchangeRate` es siempre `1`); las estrategias de balance, moneda y liquidación adicionales; y las alertas.
- **Antes de programar:** `Algorithms.md` reconoce que solo especifica en detalle la variante por defecto de cada estrategia. Esa especificación es el primer paso de la fase.
- **A redefinir:** el punto de monitoreo habla de recálculo de balances, que no existe (el balance se calcula en cada consulta, ADR-020, y `POST /balances/recalculate` está diferido).

## Fase 3 — Colaboración y experiencia

**Objetivo:** facilitar el uso cotidiano entre participantes.

- Adjuntos de recibos, comentarios e historial visible.
- Notificaciones de invitaciones, gastos, cambios y liquidaciones.
- Filtros, búsqueda, categorías configurables y dashboard de grupo. (Adelantado: filtros y búsqueda; categorías como catálogo fijo, ADR-022. Falta que sean configurables.)
- Balance global por persona: cuánto debo y me deben en todos mis grupos, separado por moneda y sin conversión implícita.
- Reparto predeterminado por grupo (por ejemplo, 60/40), que precarga el formulario y se puede cambiar en cada gasto; modificarlo no altera gastos existentes.
- Gastos recurrentes a partir de una regla confirmada por un miembro: como máximo un gasto por regla y fecha (también ante reintentos), auditado; cambiar o detener la regla no altera los gastos ya creados.
- Estado offline limitado en clientes con sincronización segura y resolución explícita de conflictos.
- Accesibilidad, localización, formatos regionales y mejora de rendimiento.

**Criterios de salida:** notificaciones auditables, acceso a adjuntos protegido y flujos principales accesibles en la PWA en PC y celular.

**Estado:** sin empezar, con adelantos: filtros y búsqueda de gastos (0.9.3), categorías como catálogo fijo (0.11.0) y una PWA instalable que abre sin conexión (0.2.0). Todavía no hay adjuntos, comentarios, notificaciones, balance global, reparto predeterminado, gastos recurrentes ni edición sin conexión con sincronización.

## Fase 4 — Reportes y administración

**Objetivo:** mejorar visibilidad, exportación y gobernanza.

- Exportaciones CSV, XLSX, PDF y JSON.
- Reportes por categoría, miembro, periodo y moneda base.
- Archivo/cierre de grupo, retención de datos y herramientas administrativas auditadas.
- Métricas operativas, límites de uso y soporte. (Adelantado: límite de solicitudes por usuario e IP, 0.9.0, ADR-011.)

**Criterios de salida:** reportes reproducibles con importes históricos y controles de descarga/autorización verificados.

## Fase 5 — Capacidades avanzadas

**Objetivo:** introducir automatización solo sobre una base validada.

- OCR de recibos con revisión humana antes de persistir gasto.
- Sugerencia de categoría y detección de duplicados, siempre explicables y confirmables.
- Presupuestos, alertas y pronóstico no vinculante.
- Integraciones bancarias o de pago, sujetas a evaluación legal, seguridad y consentimiento.
- Simulaciones de reparto sin modificar información real.

**Criterios de salida:** toda automatización es opcional, no modifica datos financieros sin confirmación y conserva auditoría.

## Fuera de alcance inicial

- Custodia de dinero, procesamiento de tarjetas o saldos bancarios propios.
- Cambiar retrospectivamente tasas, estrategias o redondeos de gastos históricos.
- Permisos administrativos globales sin controles y auditoría reforzada.

## Seguimiento

Cada iniciativa debe tener responsable, métricas de éxito, riesgos, dependencias y decisión de salida. Las prioridades se revisan periódicamente con evidencia de uso, incidencias, costo operativo y deuda técnica.
