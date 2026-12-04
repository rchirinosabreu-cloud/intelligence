import React, { useState } from 'react';
import { Card } from '@/components/ui/Card';
import { BookOpen, ChevronDown, Edit, ExternalLink, Loader2, Tag } from '@/components/ui/icons';
import { KNOWLEDGE_SECTIONS, strategyState } from '@/lib/clientKnowledge';
import { cn } from '@/lib/utils';
import { useClientKnowledge } from './knowledgeApi';
import KnowledgeEditorDialog from './KnowledgeEditorDialog';

// Conocimiento del cliente en su espacio (4 de diciembre de 2026, Rodny: «sería ideal en un widget en la sección
// del espacio del cliente»). Muestra cada sección plegada, con su estado, y el catálogo; lo mismo que lee Bria.
// Va en la primera fila, a lo ancho y estirada hasta el borde de Identidad de marca, y sin borradores: Bria llena la ficha de cada cliente y la deja aprobada,
// y el equipo la corrige con el lápiz (Rodny, 4 de diciembre de 2026). En pantallas anchas las secciones van en dos columnas.

const today = () => new Date(Date.now() - 5 * 3600000).toISOString().slice(0, 10);
const dayLabel = (value) => (value ? new Date(`${value}T12:00:00Z`).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '');
const STRATEGY_LABEL = { VIGENTE: 'vigente', PROXIMA: 'aún no empieza', VENCIDA: 'vencida' };

function Row({ open, onToggle, title, badge, preview, children, id }) {
    return (
        <li className="border-b border-zinc-100 last:border-b-0 dark:border-white/5">
            <button type="button" onClick={onToggle} aria-expanded={open} aria-controls={id} className="flex min-h-11 w-full items-center gap-2 py-2 text-left text-sm font-medium text-zinc-900 dark:text-white">
                <span className="min-w-0 flex-1 truncate">{title}</span>
                {badge}
                <ChevronDown className={cn('h-4 w-4 shrink-0 text-zinc-400 transition-transform duration-200 motion-reduce:transition-none', open && 'rotate-180')} aria-hidden="true" />
            </button>
            {!open && preview && <div className="-mt-1 pb-2.5"><p className="brain-type-help line-clamp-2 lg:line-clamp-3">{preview}</p></div>}
            <div id={id} hidden={!open} className="pb-3">{open && children}</div>
        </li>
    );
}

const ClientKnowledgeWidget = ({ client }) => {
    const { data, isLoading, isError } = useClientKnowledge(client?.id);
    const [editing, setEditing] = useState(false);
    const [openKey, setOpenKey] = useState(null);
    const sections = data?.knowledge?.sections || {};
    const filled = KNOWLEDGE_SECTIONS.filter((section) => sections[section.key]?.text);
    const products = (data?.products || []).filter((product) => product.active);
    const completeness = data?.completeness;
    const strategy = strategyState(data?.knowledge || {}, today());
    const toggle = (key) => setOpenKey((current) => (current === key ? null : key));

    return (
        <Card className="w-full p-6 lg:flex-1" data-knowledge-widget="">
            <div className="mb-3 flex items-center justify-between gap-2">
                <h3 className="brain-type-section flex items-center gap-2 text-zinc-900 dark:text-white">
                    <BookOpen className="h-4 w-4 text-zinc-500 dark:text-zinc-400" aria-hidden="true" /> Conocimiento del cliente
                </h3>
                {data?.canEdit && (
                    <button type="button" onClick={() => setEditing(true)} className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-white/10" aria-label="Editar conocimiento del cliente">
                        <Edit className="h-4 w-4" aria-hidden="true" />
                    </button>
                )}
            </div>

            {isLoading ? (
                <div className="flex items-center gap-2 text-sm text-zinc-500"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Cargando…</div>
            ) : isError ? (
                <p className="brain-type-help">No se pudo cargar. Recarga la página.</p>
            ) : (
                <div className="space-y-3">
                    <p className="brain-type-help">
                        {completeness?.filled
                            ? `${completeness.filled} de ${completeness.total} secciones${products.length ? ` · ${products.length} ${products.length === 1 ? 'producto' : 'productos'}` : ''}. Bria lo usa al responder.`
                            : data?.knowledge
                                ? 'Bria no encontró información de este cliente en la plataforma. Escríbela con el lápiz: negocio, público, qué comunica, estrategia y productos.'
                                : 'Bria está armando la ficha de este cliente con lo que hay en la plataforma. Aparece aquí en unos minutos.'}
                    </p>

                    {(filled.length > 0 || products.length > 0) && (
                        <ul className="lg:grid lg:grid-cols-2 lg:items-start lg:gap-x-8">
                            {filled.map((section) => {
                                const entry = sections[section.key];
                                const isStrategy = section.key === 'estrategia' && strategy;
                                return (
                                    <Row key={section.key} id={`knowledge-${section.key}`} open={openKey === section.key} onToggle={() => toggle(section.key)} title={section.label} preview={entry.text.replace(/^[-•]\s*/gm, '').replace(/\s+/g, ' ')}
                                        badge={isStrategy && strategy !== 'VIGENTE' ? <span className="shrink-0 rounded-full bg-zinc-100 px-2 py-0.5 text-xs font-medium text-zinc-700 dark:bg-white/10 dark:text-zinc-200">{STRATEGY_LABEL[strategy]}</span> : null}>
                                        {isStrategy && (
                                            <p className="brain-type-help mb-1.5">
                                                {[data.knowledge.strategyFrom && `Desde ${dayLabel(data.knowledge.strategyFrom)}`, data.knowledge.strategyUntil && `hasta ${dayLabel(data.knowledge.strategyUntil)}`].filter(Boolean).join(' ')} · {STRATEGY_LABEL[strategy]}
                                            </p>
                                        )}
                                        <p className="whitespace-pre-line break-words text-sm leading-relaxed text-zinc-700 dark:text-zinc-200">{entry.text}</p>
                                        {(entry.source || entry.updatedByName) && (
                                            <p className="brain-type-help mt-2">{[entry.source && `Fuente: ${entry.source}`, entry.updatedByName && `Escrito por ${entry.updatedByName}`].filter(Boolean).join(' · ')}</p>
                                        )}
                                    </Row>
                                );
                            })}
                            {products.length > 0 && (
                                <Row id="knowledge-products" open={openKey === 'productos'} onToggle={() => toggle('productos')} title={`Catálogo (${products.length})`}>
                                    <ul className="space-y-2">
                                        {products.slice(0, 30).map((product) => (
                                            <li key={product.id} className="text-sm">
                                                <div className="flex items-start justify-between gap-3">
                                                    <span className="min-w-0 break-words font-medium text-zinc-900 dark:text-white">
                                                        {product.url ? <a href={product.url} target="_blank" rel="noopener noreferrer" className="hover:underline">{product.name}<ExternalLink className="ml-1 inline h-3 w-3" aria-hidden="true" /></a> : product.name}
                                                    </span>
                                                    {product.price && <span className="shrink-0 tabular-nums text-zinc-600 dark:text-zinc-300">{product.price}</span>}
                                                </div>
                                                {(product.category || product.description) && <p className="brain-type-help line-clamp-2">{[product.category, product.description].filter(Boolean).join(' · ')}</p>}
                                            </li>
                                        ))}
                                    </ul>
                                    {products.length > 30 && <p className="brain-type-help mt-2">Y {products.length - 30} más. Ábrelos todos desde el lápiz.</p>}
                                </Row>
                            )}
                        </ul>
                    )}

                    {completeness?.filled > 0 && completeness.missing.length > 0 && (
                        <p className="brain-type-help flex items-start gap-1.5"><Tag className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" /> Falta: {completeness.missing.join(', ')}.</p>
                    )}
                </div>
            )}
            {data && <KnowledgeEditorDialog open={editing} onClose={() => setEditing(false)} data={data} />}
        </Card>
    );
};

export default ClientKnowledgeWidget;
