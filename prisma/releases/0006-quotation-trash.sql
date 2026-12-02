-- Papelera de cotizaciones: eliminar pasa la cotización a ELIMINADA y guarda cuándo, quién y su estado anterior
-- para poder restaurarla. Ninguna fila existente cambia.
ALTER TYPE public."QuotationStatus" ADD VALUE IF NOT EXISTS 'ELIMINADA';
ALTER TABLE public."Quotation"
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS deleted_by_name TEXT,
  ADD COLUMN IF NOT EXISTS deleted_status TEXT;
