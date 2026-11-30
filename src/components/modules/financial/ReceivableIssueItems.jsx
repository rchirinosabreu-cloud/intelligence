import MoneyInput from '@/components/ui/MoneyInput';
import { formatReceivableMoney } from '@/lib/receivableCurrency';
import { RECEIVABLE_DISCOUNT_LABEL_DEFAULT, RECEIVABLE_ITEM_MAX } from '@/lib/receivableDocument';

const FIELD = 'w-full rounded-lg border border-zinc-200 bg-white px-3 py-2.5 text-sm dark:border-white/10 dark:bg-zinc-950 dark:text-white';
const QUIT = 'min-h-11 rounded-lg border border-zinc-200 px-3 text-sm text-zinc-600 hover:bg-zinc-50 dark:border-white/10 dark:text-zinc-300 dark:hover:bg-white/5';
const LINK = 'min-h-11 text-sm font-medium text-primary underline underline-offset-2';
const ROW = 'grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,10rem)_auto]';

// El concepto de una cuenta de cobro crece con su texto, sin límite de caracteres (Rodny, 27 de noviembre de 2026).
const growToFit = (element) => {
    if (!element) return;
    element.style.height = 'auto';
    element.style.height = `${element.scrollHeight + 2}px`;
};

/**
 * Las cuentas del formulario de emisión. Un descuento debajo de los conceptos, como la comisión de Mio (Elisa, 30 de
 * noviembre de 2026): cada concepto conserva su valor y lo que se cobra es la suma menos el descuento.
 */
export const receivableIssueTotals = (form) => {
    const subtotal = (form?.items || []).reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
    const discount = form?.discount?.open ? Math.max(Number(form.discount.amount) || 0, 0) : 0;
    return {
        subtotal,
        discount,
        total: Math.round((subtotal - discount) * 100) / 100,
        discountPayload: discount > 0 ? { label: String(form.discount.label || '').trim() || RECEIVABLE_DISCOUNT_LABEL_DEFAULT, amount: discount } : null
    };
};

/** Los conceptos con su valor, el descuento opcional y los totales de la cuenta de cobro que se emite o corrige. */
export default function ReceivableIssueItems({ form, setForm }) {
    const { subtotal, discount, total } = receivableIssueTotals(form);
    const setItem = (index, patch) => setForm((current) => ({
        ...current,
        items: current.items.map((item, position) => (position === index ? { ...item, ...patch } : item))
    }));
    const setDiscount = (patch) => setForm((current) => ({ ...current, discount: { label: '', amount: '', ...current.discount, open: true, ...patch } }));
    return (
        <>
            <ul className="space-y-2">
                {form.items.map((item, index) => (
                    <li key={index} className={ROW}>
                        <textarea required rows={1} value={item.description} aria-label={`Descripción del concepto ${index + 1}`}
                            ref={growToFit}
                            onChange={(event) => { growToFit(event.target); setItem(index, { description: event.target.value }); }}
                            placeholder="Fee mensual"
                            className="block max-h-72 min-h-[2.75rem] w-full resize-y rounded-lg border border-zinc-200 bg-white px-3 py-2.5 text-sm leading-5 dark:border-white/10 dark:bg-zinc-950 dark:text-white" />
                        <MoneyInput required min="0.01" value={item.amount} aria-label={`Valor del concepto ${index + 1}`}
                            onChange={(amount) => setItem(index, { amount })} className={FIELD} />
                        {form.items.length > 1 && <button type="button" aria-label={`Quitar el concepto ${index + 1}`}
                            onClick={() => setForm((current) => ({ ...current, items: current.items.filter((_, position) => position !== index) }))}
                            className={QUIT}>Quitar</button>}
                    </li>
                ))}
            </ul>
            {form.discount?.open && (
                <div data-issue-discount className="space-y-1.5 rounded-lg border border-dashed border-zinc-300 p-3 dark:border-white/15">
                    <p className="text-sm text-zinc-700 dark:text-zinc-200">Descuento</p>
                    <div className={ROW}>
                        <input value={form.discount.label} maxLength={200} aria-label="Motivo del descuento"
                            onChange={(event) => setDiscount({ label: event.target.value })}
                            placeholder={RECEIVABLE_DISCOUNT_LABEL_DEFAULT} className={FIELD} />
                        <MoneyInput value={form.discount.amount} aria-label="Valor del descuento"
                            onChange={(amount) => setDiscount({ amount })} className={FIELD} />
                        <button type="button" aria-label="Quitar el descuento"
                            onClick={() => setForm((current) => ({ ...current, discount: { open: false, label: '', amount: '' } }))}
                            className={QUIT}>Quitar</button>
                    </div>
                    <p className="text-xs text-zinc-500">Los conceptos conservan su valor. El documento muestra el subtotal, el descuento y el total a pagar.</p>
                    {discount > 0 && total <= 0 && <p role="alert" className="text-sm text-destructive brain-destructive-text">El descuento tiene que ser menor que la suma de los conceptos.</p>}
                </div>
            )}
            <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex flex-wrap gap-x-4">
                    {form.items.length < RECEIVABLE_ITEM_MAX && <button type="button"
                        onClick={() => setForm((current) => ({ ...current, items: [...current.items, { description: '', amount: '' }] }))}
                        className={LINK}>Añadir concepto</button>}
                    {!form.discount?.open && <button type="button" data-add-discount onClick={() => setDiscount({ open: true })} className={LINK}>Añadir descuento</button>}
                </div>
                <div className="text-right text-sm text-zinc-700 dark:text-zinc-200" data-issue-totals>
                    {discount > 0 && (
                        <>
                            <p>Subtotal {formatReceivableMoney(subtotal, form.currency)}</p>
                            <p>Descuento -{formatReceivableMoney(discount, form.currency)}</p>
                        </>
                    )}
                    <p className={discount > 0 ? 'mt-1' : 'leading-[2.75rem]'}>{discount > 0 ? 'Total a pagar' : 'Total del documento'} <strong className="text-zinc-900 dark:text-white">{formatReceivableMoney(total, form.currency)}</strong></p>
                </div>
            </div>
        </>
    );
}
