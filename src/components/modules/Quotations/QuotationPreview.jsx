import React from 'react';
import { X } from '@/components/ui/icons';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { QuotationClientView } from '@/components/public/Quotations/PublicQuotation';
import QuotationBriaReview from './QuotationBriaReview';

// La propuesta en pantalla completa, tal como la verá el cliente, sin guardarla ni emitirla (Francisco, 28 de
// noviembre de 2026: «yo quiero ver la propuesta antes de emitirla; los borradores se pueden ver»). Usa el diálogo
// compartido: atrapa el foco, cierra con Escape y queda por encima del header y del menú.
export default function QuotationPreview({ quotation, quotationId = null, onClose }) {
    return (
        <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
            <DialogContent
                showCloseButton={false}
                data-quotation-preview
                className="left-0 top-0 block h-[100dvh] max-h-none w-screen max-w-none translate-x-0 translate-y-0 gap-0 overflow-y-auto rounded-none border-0 bg-[#f7f7fa] p-0 shadow-none data-[state=open]:zoom-in-100 data-[state=closed]:zoom-out-100 data-[state=open]:slide-in-from-left-0 data-[state=open]:slide-in-from-top-0 data-[state=closed]:slide-out-to-left-0 data-[state=closed]:slide-out-to-top-0 dark:bg-zinc-950 sm:rounded-none"
            >
                <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-zinc-200 bg-white/95 px-4 py-2 backdrop-blur dark:border-zinc-800 dark:bg-zinc-900/95 sm:px-6">
                    <div className="min-w-0">
                        <DialogTitle className="truncate text-sm max-sm:sr-only font-semibold text-zinc-900 dark:text-zinc-100">Vista previa del cliente</DialogTitle>
                        <DialogDescription className="sr-only">La propuesta tal como la verá el cliente. Todavía no se ha enviado.</DialogDescription>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
                    <QuotationBriaReview quotation={quotation} quotationId={quotationId} />
                    <DialogClose data-quotation-preview-close
                        className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl border border-zinc-200 bg-white px-4 text-sm font-semibold text-zinc-800 transition-colors hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:hover:bg-zinc-800">
                        <X className="h-4 w-4" />Volver a editar
                    </DialogClose>
                    </div>
                </div>
                <QuotationClientView quotation={quotation} preview />
            </DialogContent>
        </Dialog>
    );
}
