-- Hora "de pared" opcional del gasto (HH:MM, 24 h, sin zona horaria). Solo se muestra y ordena:
-- los balances no la usan. Los gastos anteriores quedan sin hora (NULL).
ALTER TABLE expenses ADD COLUMN expense_time TEXT
  CHECK (expense_time IS NULL OR expense_time GLOB '[0-2][0-9]:[0-5][0-9]');
