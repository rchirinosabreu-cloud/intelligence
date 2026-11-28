import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from '@/components/ui/icons';
import { QuotationClientView } from '@/components/public/Quotations/PublicQuotation';

// La propuesta en pantalla completa, tal como la verá el cliente, sin guardarla ni emitirla (Francisco, 28 de
// noviembre de 2026: «yo quiero ver la propuesta antes de emitirla; los borradores se pueden ver»).
export default function QuotationPreview({ quotation, onClose }) {
    const closeButton = useRef(null);

    useEffect(() => {
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        closeButton.current?.focus();
        const onKey = (event) => { if (event.key === 'Escape') onClose(); };
        window.addEventListener('keydown', onKey);
        return () => {
            document.body.style.overflow = previousOverflow;
            window.removeEventListener('keydown', onKey);
        };
    }, [onClose]);

    return createPortal(
        <div role="dialog" aria-modal="true" aria-label="Vista previa de la propuesta" data-quotation-preview
            className="fixed inset-0 z-[60] overflow-y-auto overscroll-contain bg-[#f7f7fa] dark:bg-zinc-950">
            <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-zinc-200 bg-white/95 px-4 py-2 backdrop-blur dark:border-zinc-800 dark:bg-zinc-900/95 sm:px-6">
                <p className="min-w-0 truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100">Vista previa del cliente</p>
                <button ref={closeButton} type="button" onClick={onClose} data-quotation-preview-close
                    className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl border border-zinc-200 bg-white px-4 text-sm font-semibold text-zinc-800 transition-colors hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:hover:bg-zinc-800">
                    <X className="h-4 w-4" />Volver a editar
                </button>
            </div>
            <QuotationClientView quotation={quotation} preview />
        </div>,
        document.body
    );
}
