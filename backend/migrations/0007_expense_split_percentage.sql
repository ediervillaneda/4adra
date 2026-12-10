-- 0007: porcentaje de cada parte en un reparto PERCENTAGE (historia #6 de la pieza 3,
-- docs/DatabaseSchema.md). Decimal exacto en TEXT; NULL en los demás tipos de reparto.
ALTER TABLE expense_splits ADD COLUMN percentage TEXT;
