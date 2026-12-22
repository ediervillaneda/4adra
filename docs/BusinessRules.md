# BusinessRules.md

> **Proyecto:** 4adra  
> **Versión:** 1.0  
> **Estado:** Draft

## Objetivo

Define qué operaciones están permitidas y cómo se comporta la plataforma. Estas reglas prevalecen sobre decisiones de implementación.

## Principios generales

- La información financiera se deriva de gastos, participaciones y liquidaciones. Los balances no se editan manualmente.
- El historial es inmutable y toda modificación es auditable.
- Un gasto tiene exactamente un pagador. Si varias personas pagaron, se crean gastos separados.
- La tasa de conversión usada queda congelada y los gastos históricos no se recalculan con nuevas tasas.

## Usuarios y grupos

Un usuario puede crear y pertenecer a grupos, registrar gastos y confirmar liquidaciones. No puede acceder ni modificar grupos sin pertenencia, ni borrar auditoría.

Para salir del grupo o ser removido, el miembro debe tener un balance exactamente en cero. Un saldo a favor y una deuda bloquean ambas operaciones con `MEMBER_HAS_BALANCE`. Solo cuentan los gastos activos y los pagos confirmados. Se permite salir con un pago pendiente si el balance es cero. El pago pendiente no puede confirmarse mientras el balance no lo permita y puede cancelarse o rechazarse según los permisos vigentes.

Un grupo debe conservar al menos un propietario, puede tener administradores, gastos y archivarse; archivarlo conserva sus registros. Solo un Owner puede archivarlo y todos los balances, incluidos los de exmiembros, deben estar en cero. Los pagos pendientes no afectan el balance y se cancelan, con auditoría, al archivar. El archivado comprueba que los gastos activos y los pagos confirmados del cálculo sigan vigentes.

| Rol | Permisos principales |
|---|---|
| Owner | Administrar, roles, miembros y archivo |
| Administrator | Gastos, invitaciones, confirmación y rechazo de liquidaciones |
| Member | Registrar, editar y eliminar cualquier gasto activo del grupo, comentar y consultar balances |
| ReadOnly | Consultar información |

Un administrador no puede eliminar al propietario. Un Member puede editar o eliminar (soft delete) cualquier gasto activo del grupo, no solo los que registró.

La eliminación comprueba la versión del gasto activo y lo excluye de los balances desde la siguiente consulta. Repetir la eliminación con permisos vigentes confirma el borrado sin cambiar de nuevo el gasto.

## Gastos y repartos

Todo gasto requiere grupo, pagador, moneda, monto positivo, fecha y tipo de división. No se aceptan montos cero o negativos, monedas inexistentes ni grupos inexistentes.

Tipos: `Equal`, `ExactAmount`, `Percentage`, `Shares`, `Custom`. El MVP (Roadmap Fase 1) habilita `Equal`, `ExactAmount`, `Percentage` y `Shares`; `Custom` (en la PWA, "Combinado") se habilitó en la Fase 2: cada participante trae un importe fijo o un porcentaje del saldo que queda tras los fijos (ver `docs/Algorithms.md` § Custom Split).

- Igual: todos aportan lo mismo.
- Monto exacto: la suma coincide con el gasto.
- Porcentaje: la suma es exactamente 100 %.
- Partes: cada participante indica un entero positivo y seguro. El sistema calcula los importes proporcionales y ajusta el residuo por `UserId` ascendente (ver `Algorithms.md`).
- Personalizado: debe ser consistente y totalizar el gasto.

Solo miembros activos del grupo pueden participar en gastos nuevos. Un miembro eliminado permanece en el historial. Al editar, quien ya figuraba como pagador o participante puede seguir en el gasto. Toda persona que se incorpore debe ser miembro activo. Restaurar un gasto eliminado conserva su pagador y su reparto, incluso con exmiembros, y lo reincorpora a los balances.

## Perfil de cálculo

Cada grupo tiene un `CalculationProfile` versionado. Determina estrategias de división, balance, conversión, redondeo y generación de liquidaciones. Un cambio de perfil no altera el resultado histórico de gastos existentes: cada gasto mantiene la versión con que fue creado.

## Balances y liquidaciones

```text
Balance = Pagado - Consumido + Enviado - Recibido
```

Positivo: recibe; negativo: paga; cero: saldado. La suma de balances de un grupo es cero.

Una liquidación pendiente puede pasar a confirmada, cancelada o rechazada. Las tres transiciones registran auditoría. Solo la confirmación aplica el pago a los balances. Al registrar y confirmar, el importe debe ser positivo, origen y destino deben diferir, y el monto no puede superar la deuda del origen ni el saldo a favor del destino. Ver [Liquidaciones](api/Settlements.md) para los permisos de registro, confirmación, cancelación y rechazo.

## Adjuntos, comentarios y categorías

Las categorías son un catálogo global gestionado por la plataforma, común a todos los grupos (no configurable por grupo). Adjuntos (imágenes, PDF, facturas y comprobantes) se guardan en Cloudflare R2, no en D1. Los comentarios son una capacidad planificada para `Roadmap.md` Fase 3 (no forman parte del modelo de entidades ni del esquema actual): cuando se especifiquen, no deberán alterar gastos ni balances, y deberán formar parte del historial auditable.

## Eliminación, auditoría y notificaciones

Usar soft delete (`ACTIVE`, `ARCHIVED`, `DELETED`). Nunca eliminar físicamente auditoría, liquidaciones confirmadas ni tasas históricas.

Crear, editar, eliminar, restaurar, confirmar, cancelar y rechazar son operaciones auditables. Las invitaciones, gastos, modificaciones, liquidaciones, roles, eliminaciones y archivado generan notificaciones pertinentes.

## Reglas de consistencia

1. Cada gasto pertenece a un grupo y tiene un pagador.
2. Participantes y pagador pertenecen al grupo.
3. Los splits totalizan el gasto.
4. Toda liquidación corresponde a una deuda existente y no es consigo mismo.
5. Los balances se regeneran; jamás se editan.
6. Toda modificación genera auditoría y las operaciones importantes, un evento de dominio.
7. La información financiera no se borra físicamente.

## Rendimiento y agentes IA

Minimizar lecturas y escrituras, usar índices, recalcular solo lo necesario y evitar N+1. Los agentes deben respetar estas reglas, reutilizar lógica, escribir pruebas y actualizar documentación. Las reglas de negocio existen exclusivamente en el backend.
