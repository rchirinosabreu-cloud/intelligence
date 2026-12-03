-- IVA dentro de un movimiento: la parte de un ingreso que es IVA cobrado, o de un egreso que es IVA entregado a la
-- DIAN. Columna nueva en cero; ningún movimiento existente cambia.
ALTER TABLE public."FinancialRecord" ADD COLUMN IF NOT EXISTS "vatAmount" DECIMAL(65,30) NOT NULL DEFAULT 0;
