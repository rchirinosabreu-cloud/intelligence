// La mensualidad del resumen del formulario. Con descuento sale «antes / ahora por mes», igual que en la propuesta y el
// PDF (Francisco, 28 de noviembre de 2026; Rodny, 1 de diciembre de 2026: en el formulario solo se veía al final).
export default function QuotationMonthlyLine({ totals, format, label = 'Inversión mensual', emptyLabel = null }) {
    const monthly = Number(totals?.monthlySubtotal) || 0;
    if (!(monthly > 0)) {
        return emptyLabel ? <div className="flex justify-between text-xs"><span className="text-zinc-500">{emptyLabel}</span><span className="font-medium">No incluidos</span></div> : null;
    }
    const discounted = totals.discountAmount > 0 && totals.monthlyAfterDiscount < monthly;
    return (
        <div className="flex flex-wrap justify-between gap-x-3 text-xs" data-form-monthly>
            <span className="text-zinc-500">{discounted ? `${label} con descuento` : label}</span>
            <span className="font-medium">
                {discounted && <span className="mr-2 font-normal text-zinc-400 line-through">{format(monthly)}</span>}
                <span className={discounted ? 'text-brand-green-deep dark:text-brand-green' : undefined}>{format(discounted ? totals.monthlyAfterDiscount : monthly)}</span>
            </span>
        </div>
    );
}
