// Las notas internas de una parrilla se guardan como una lista en un solo campo de texto.
export const parsePlanInternalNotes = (value) => {
  if (!value || typeof value !== 'string') return [];

  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed)) {
      return parsed.map(note => String(note || '').trim()).filter(Boolean);
    }
  } catch (error) {
    // Legacy plans stored one plain textarea. Show that as the first note.
  }

  const legacyNote = value.trim();
  return legacyNote ? [legacyNote] : [];
};

export const serializePlanInternalNotes = (notes) => JSON.stringify(
  notes.map(note => String(note || '').trim()).filter(Boolean)
);
