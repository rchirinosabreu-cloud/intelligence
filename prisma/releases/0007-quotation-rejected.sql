-- Propuesta rechazada: el cliente dijo que no. Guarda cuándo, quién lo registró, el motivo y el estado anterior para
-- poder reabrirla. Ninguna fila existente cambia.
ALTER TYPE public."QuotationStatus" ADD VALUE IF NOT EXISTS 'RECHAZADA';
ALTER TABLE public."Quotation"
  ADD COLUMN IF NOT EXISTS rejected_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS rejected_by_name TEXT,
  ADD COLUMN IF NOT EXISTS rejected_reason TEXT,
  ADD COLUMN IF NOT EXISTS rejected_status TEXT;
