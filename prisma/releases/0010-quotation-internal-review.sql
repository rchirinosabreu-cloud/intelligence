-- Revisión interna de una propuesta: quién la pidió, a quién, con qué nota, y qué respondió («Aprobada para enviar»
-- o cambios pedidos). Columnas nuevas, todas vacías; ninguna fila existente cambia.
ALTER TABLE public."Quotation"
  ADD COLUMN IF NOT EXISTS review_status TEXT,
  ADD COLUMN IF NOT EXISTS review_requested_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS review_requested_by_id TEXT,
  ADD COLUMN IF NOT EXISTS review_requested_by_name TEXT,
  ADD COLUMN IF NOT EXISTS review_reviewer_id TEXT,
  ADD COLUMN IF NOT EXISTS review_reviewer_name TEXT,
  ADD COLUMN IF NOT EXISTS review_note TEXT,
  ADD COLUMN IF NOT EXISTS review_answer TEXT,
  ADD COLUMN IF NOT EXISTS review_answered_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS review_edited_after BOOLEAN NOT NULL DEFAULT false;
