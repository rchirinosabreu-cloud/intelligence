// El IVA de una factura (Elisa, 3 de diciembre de 2026: «con el IVA yo le hago el favor a la DIAN de recogerlo,
// guardarlo y después dárselo … es un dinero que entra a Brain pero no es de Brain, es de la DIAN, así que no debería
// contar como ingresos»). No es una retención: esa plata sí entra a la cuenta. Por eso no es una fila aparte ni otro
// movimiento: es una parte del mismo movimiento, `FinancialRecord.vatAmount`. En un ingreso es IVA cobrado; en un
// egreso, IVA entregado a la DIAN. El flujo de caja lo sigue contando entero, porque es dinero que de verdad se movió;
// los ingresos y gastos de operar, el margen y la rentabilidad lo apartan, igual que apartan los préstamos.
//
// Esta regla la leen la pantalla (para frenar antes de enviar) y el servidor (la cerradura).

const number = (value) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
};

/** El IVA de un movimiento, nunca negativo ni mayor que el propio movimiento. */
export const vatOf = (record) => Math.min(Math.max(number(record?.vatAmount), 0), Math.max(number(record?.amount), 0));

/** Lo que de verdad es ingreso o gasto de un movimiento: su valor sin el IVA. */
export const amountWithoutVat = (record) => Math.round((number(record?.amount) - vatOf(record)) * 100) / 100;

/** Qué tiene mal el IVA escrito, en palabras; `null` si está bien o vacío. */
export const vatProblem = (vat, amount) => {
    if (vat === undefined || vat === null || vat === '') return null;
    const value = Number(vat);
    if (!Number.isFinite(value) || value < 0) return 'El IVA debe ser un valor positivo.';
    if (Math.abs(value * 100 - Math.round(value * 100)) > 1e-6) return 'El IVA admite como máximo dos decimales.';
    if (Number.isFinite(Number(amount)) && value > Number(amount) + 0.005) return 'El IVA no puede ser mayor que el valor que entró.';
    return null;
};

/** IVA cobrado y entregado en una lista de movimientos, y lo que queda por entregar a la DIAN. */
export const vatTotals = (records = []) => {
    let collected = 0, paid = 0;
    for (const record of records) {
        if (record?.type === 'INCOME') collected += vatOf(record);
        else if (record?.type === 'EXPENSE') paid += vatOf(record);
    }
    const round = (value) => Math.round(value * 100) / 100;
    return { vatCollected: round(collected), vatPaid: round(paid), vatPending: round(collected - paid) };
};
