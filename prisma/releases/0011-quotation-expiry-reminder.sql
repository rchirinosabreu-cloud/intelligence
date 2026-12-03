-- Aviso de propuesta vencida sin respuesta: la vigencia de la que ya se avisó, para no repetir. Columna nueva y vacía;
-- ninguna fila existente cambia.
ALTER TABLE public."Quotation" ADD COLUMN IF NOT EXISTS expiry_notified_for TIMESTAMPTZ;
