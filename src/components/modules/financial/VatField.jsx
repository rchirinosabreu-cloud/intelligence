import React from 'react';
import MoneyInput from '@/components/ui/MoneyInput';
import { vatProblem } from '@/lib/financialVat';

// El IVA de una factura (Elisa, 3 de diciembre de 2026): entra a la cuenta con el pago, pero es de la DIAN y no cuenta
// como ingreso. El mismo campo sirve al registrar un pago, al corregirlo y en un movimiento; la regla está en
// `financialVat.js`.
const money = value => Number(value || 0).toLocaleString('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 2 });
const TEXT = {
  INCOME: { label: 'IVA de la factura', help: 'Si este pago trae IVA de una factura electrónica, escribe cuánto es. Entra a la cuenta, pero no cuenta como ingreso: es dinero de la DIAN.', rest: 'Cuenta como ingreso' },
  EXPENSE: { label: 'IVA entregado a la DIAN', help: 'Si con este egreso le entregas a la DIAN el IVA que recaudaste, escribe cuánto es. Sale de la cuenta, pero no cuenta como gasto.', rest: 'Cuenta como gasto' }
};

export default function VatField({ kind = 'INCOME', value, amount, onChange, inputClassName = '', className = '' }) {
  const text = TEXT[kind] || TEXT.INCOME;
  const problem = vatProblem(value, Number(amount) > 0 ? amount : undefined);
  const vat = Number(value) || 0;
  return (
    <div data-vat-field={kind} className={`space-y-1.5 text-sm ${className}`}>
      <label className="block space-y-1.5"><span className="block">{text.label} <span className="text-zinc-400">(opcional)</span></span><MoneyInput className={inputClassName} min="0" value={value || ''} onChange={onChange} aria-label={text.label} /></label>
      <p className="text-xs text-zinc-500 dark:text-zinc-400">{text.help}</p>
      {problem
        ? <p role="alert" className="text-xs text-destructive brain-destructive-text">{problem}</p>
        : vat > 0 && Number(amount) > 0 && <p data-vat-rest className="text-xs text-zinc-600 dark:text-zinc-300">{text.rest}: {money(Number(amount) - vat)}.</p>}
    </div>
  );
}
