-- Categoría opcional del gasto: id del catálogo fijo del dominio (ADR-022). Solo clasifica y filtra:
-- los balances no la usan. Los gastos anteriores quedan sin categoría (NULL).
ALTER TABLE expenses ADD COLUMN category_id TEXT;
