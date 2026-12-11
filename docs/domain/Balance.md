# Balance

> **Dominio:** 4adra / Balance

`Balance` es la posición financiera regenerable de un usuario en un grupo. Se calcula en cada consulta en la moneda base (ADR-020) desde los gastos activos, sus repartos y las liquidaciones confirmadas.

## Propiedades y cálculo

El cálculo usa `userId`, `paid` y `consumed` de gastos, `sent` y `received` de pagos confirmados y el saldo `balance`, todos exactos en la moneda base.

```text
balance = paid - consumed + sent - received
Σ paid = Σ consumed
Σ sent = Σ received
Σ balance = 0
```

Saldo positivo significa que al usuario le deben dinero. Saldo negativo significa que debe pagar. Se incluyen los miembros activos y los exmiembros que aparecen en un gasto activo o un pago confirmado, aunque no figuren en ninguno de los gastos activos.

Cada consulta deriva el balance del estado vigente. `calculatedAt` indica cuándo se calculó e `isDirty` es `false`. Los gastos eliminados y pagos pendientes se excluyen.

## Relación con sugerencias

La estrategia de liquidación recibe estos mismos balances y genera transferencias sugeridas. Las transferencias reales afectan el saldo cuando la liquidación se confirma.
