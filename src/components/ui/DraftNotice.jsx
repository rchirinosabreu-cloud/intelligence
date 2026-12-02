import React from 'react';

const link = 'min-h-11 underline underline-offset-2 disabled:opacity-50';

// El conflicto bloquea la edición y el guardado; decirlo en letra pequeña pasaba inadvertido (reunión del 2 de
// diciembre de 2026: «le doy emitir, emitir y no me deja»). Va como aviso fijo, a la vista aunque se baje.
export default function DraftNotice({ draft, disabled = false }) {
  if (!draft.saved && !draft.restored && !draft.unavailable && !draft.conflict) return null;
  if (draft.conflict) return <div data-form-draft data-form-draft-conflict className="sticky top-2 z-30 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-950 shadow-sm dark:border-amber-500/40 dark:bg-amber-950 dark:text-amber-50">
    <p role="alert" className="font-semibold">Esta pantalla está en pausa: no deja editar ni guardar hasta que elijas con cuál versión seguir.</p>
    <p className="mt-1">Lo guardado cambió después de que empezaste a escribir aquí (otra persona lo modificó o lo cambiaste en otra pestaña) y este navegador conserva lo que tú habías escrito. Descartar abre la versión guardada; recuperar vuelve a poner lo tuyo en el formulario.</p>
    <div className="mt-1 flex flex-wrap gap-x-5">
      <button type="button" disabled={disabled} onClick={draft.discard} className={`${link} font-semibold text-destructive brain-destructive-text`}>Descartar borrador</button>
      <button type="button" disabled={disabled} onClick={draft.recover} className={link}>Recuperar borrador</button>
    </div>
  </div>;
  return <div data-form-draft className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-600 dark:text-zinc-300">
    <span role="status">{draft.unavailable ? 'No se pudo conservar el borrador en este navegador.' : draft.restored ? 'Se recuperó lo que estabas escribiendo.' : 'Borrador conservado en este navegador.'}</span>
    <button type="button" disabled={disabled} onClick={draft.discard} className={`${link} text-destructive brain-destructive-text`}>Descartar borrador</button>
  </div>;
}
