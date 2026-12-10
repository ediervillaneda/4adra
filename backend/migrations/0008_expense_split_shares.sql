-- 0008: número de partes por participante en un reparto SHARES (historia #7 de la pieza 3).
-- Entero positivo; NULL en los demás tipos de reparto.
ALTER TABLE expense_splits ADD COLUMN shares INTEGER;
