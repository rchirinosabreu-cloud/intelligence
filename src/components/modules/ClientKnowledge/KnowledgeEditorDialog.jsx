import React, { useEffect, useState } from 'react';
import { toast } from 'react-hot-toast';
import { Pencil, Plus, Trash2 } from '@/components/ui/icons';
import { useConfirmDialog } from '@/components/ui/ConfirmDialog';
import Select from '@/components/ui/Select';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { BrainDatePicker } from '@/components/ui/BrainDatePicker';
import { KNOWLEDGE_LIMITS, KNOWLEDGE_SECTIONS, KNOWLEDGE_STATUS, normalizeKnowledgeInput, normalizeProductInput } from '@/lib/clientKnowledge';
import { useRemoveProduct, useSaveKnowledge, useSaveProduct } from './knowledgeApi';

// Editar el conocimiento del cliente. «Contexto» se guarda entero con «Guardar»; cada producto del catálogo se
// guarda en cuanto se agrega o se cambia, igual que los archivos de la ficha de marca.

const field = 'min-h-11 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 dark:border-white/10 dark:bg-zinc-950 dark:text-white';

function Label({ text, children, className = '' }) {
    return <label className={`block space-y-1.5 text-sm text-zinc-700 dark:text-zinc-200 ${className}`}><span className="block">{text}</span>{children}</label>;
}

const fromKnowledge = (knowledge) => ({
    strategyFrom: knowledge?.strategyFrom || '',
    strategyUntil: knowledge?.strategyUntil || '',
    sections: Object.fromEntries(KNOWLEDGE_SECTIONS.map(({ key }) => {
        const entry = knowledge?.sections?.[key];
        return [key, { text: entry?.text || '', status: entry?.status || KNOWLEDGE_STATUS.APPROVED, source: entry?.source || '' }];
    }))
});
const EMPTY_PRODUCT = { name: '', price: '', category: '', url: '', description: '', active: true };

export default function KnowledgeEditorDialog({ open, onClose, data }) {
    const save = useSaveKnowledge();
    const [form, setForm] = useState(() => fromKnowledge(data?.knowledge));
    const [error, setError] = useState(null);
    const [tab, setTab] = useState('contexto');
    // La revisión se congela con el formulario: si la consulta se refresca mientras se edita, guardar con la
    // revisión nueva y el texto viejo pisaría lo que otra persona guardó.
    const [revision, setRevision] = useState(() => data?.knowledge?.revision ?? null);

    useEffect(() => {
        if (open) { setForm(fromKnowledge(data?.knowledge)); setRevision(data?.knowledge?.revision ?? null); setError(null); }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);

    const setSection = (key, patch) => setForm((current) => ({ ...current, sections: { ...current.sections, [key]: { ...current.sections[key], ...patch } } }));

    const submit = async (event) => {
        event.preventDefault();
        const input = { ...form, strategyFrom: form.strategyFrom || null, strategyUntil: form.strategyUntil || null };
        const { problems } = normalizeKnowledgeInput(input);
        if (problems.length) { setError(problems[0]); return; }
        try {
            await save.mutateAsync({ clientId: data.client.id, input: { ...input, revision } });
            toast.success('Conocimiento guardado');
            onClose();
        } catch (failure) {
            console.error('[Conocimiento] No se pudo guardar:', failure, failure.body);
            setError(failure.message);
        }
    };

    return (
        <Dialog open={open} onOpenChange={(next) => !next && !save.isPending && onClose()}>
            <DialogContent overlayClassName="z-[80]" className="z-[81] max-h-[90vh] overflow-y-auto dark:bg-zinc-900 sm:max-w-2xl" onOpenAutoFocus={(event) => { event.preventDefault(); event.currentTarget.focus(); }}>
                <DialogHeader>
                    <DialogTitle>Conocimiento de {data?.client?.name}</DialogTitle>
                    <DialogDescription>Lo que el equipo y Bria necesitan saber para responder sin preguntar.</DialogDescription>
                </DialogHeader>
                <Tabs value={tab} onValueChange={setTab}>
                    <TabsList className="grid w-full grid-cols-2">
                        <TabsTrigger value="contexto" className="min-h-9">Contexto</TabsTrigger>
                        <TabsTrigger value="catalogo" className="min-h-9">Catálogo ({(data?.products || []).length})</TabsTrigger>
                    </TabsList>
                    <TabsContent value="contexto" className="mt-4">
                        <form onSubmit={submit} className="space-y-6">
                            {KNOWLEDGE_SECTIONS.map((section) => {
                                const entry = form.sections[section.key];
                                return (
                                    <fieldset key={section.key} className="space-y-2">
                                        <legend className="brain-type-section mb-1 text-zinc-900 dark:text-white">{section.label}</legend>
                                        {section.key === 'estrategia' && (
                                            <div className="grid grid-cols-2 gap-2">
                                                <Label text="Desde"><BrainDatePicker ariaLabel="Estrategia desde" isClearable placeholder="Opcional" value={form.strategyFrom} onChange={(value) => setForm((c) => ({ ...c, strategyFrom: value || '' }))} className="rounded-lg py-2.5" /></Label>
                                                <Label text="Hasta"><BrainDatePicker ariaLabel="Estrategia hasta" isClearable placeholder="Opcional" value={form.strategyUntil} onChange={(value) => setForm((c) => ({ ...c, strategyUntil: value || '' }))} className="rounded-lg py-2.5" /></Label>
                                            </div>
                                        )}
                                        <textarea aria-label={section.label} className={`${field} min-h-28`} maxLength={KNOWLEDGE_LIMITS.sectionChars} value={entry.text} onChange={(e) => setSection(section.key, { text: e.target.value })} placeholder={section.hint} />
                                        {entry.text.trim() && (
                                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_10rem]">
                                                <Label text="Fuente (opcional)"><input className={field} value={entry.source} onChange={(e) => setSection(section.key, { source: e.target.value })} placeholder="Reunión de arranque, brief 2026…" /></Label>
                                                <Label text="Estado">
                                                    <Select className={field} value={entry.status} onChange={(e) => setSection(section.key, { status: e.target.value })}>
                                                        <option value={KNOWLEDGE_STATUS.APPROVED}>Aprobado</option>
                                                        <option value={KNOWLEDGE_STATUS.DRAFT}>Borrador</option>
                                                    </Select>
                                                </Label>
                                            </div>
                                        )}
                                    </fieldset>
                                );
                            })}
                            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
                            <DialogFooter className="gap-2">
                                <Button type="button" variant="ghost" className="min-h-11" onClick={onClose} disabled={save.isPending}>Cancelar</Button>
                                <Button type="submit" className="min-h-11" disabled={save.isPending}>{save.isPending ? 'Guardando…' : 'Guardar'}</Button>
                            </DialogFooter>
                        </form>
                    </TabsContent>
                    <TabsContent value="catalogo" className="mt-4">
                        <ProductsEditor data={data} />
                    </TabsContent>
                </Tabs>
            </DialogContent>
        </Dialog>
    );
}

function ProductForm({ initial, onSubmit, onCancel, pending, submitLabel }) {
    const [product, setProduct] = useState(initial);
    const [error, setError] = useState(null);
    const set = (key, value) => setProduct((current) => ({ ...current, [key]: value }));
    const submit = async (event) => {
        event.preventDefault();
        const { problems } = normalizeProductInput(product);
        if (problems.length) { setError(problems[0]); return; }
        try { await onSubmit(product); setError(null); } catch (failure) { console.error('[Conocimiento] No se pudo guardar el producto:', failure, failure.body); setError(failure.message); }
    };
    return (
        <form onSubmit={submit} className="space-y-2 rounded-xl border border-zinc-200 p-3 dark:border-white/10">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_9rem]">
                <Label text="Producto o servicio"><input className={field} value={product.name} onChange={(e) => set('name', e.target.value)} placeholder="Panel solar 550 W" required /></Label>
                <Label text="Precio (opcional)"><input className={field} value={product.price || ''} onChange={(e) => set('price', e.target.value)} placeholder="COP 900.000" /></Label>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <Label text="Categoría (opcional)"><input className={field} value={product.category || ''} onChange={(e) => set('category', e.target.value)} placeholder="Paneles" /></Label>
                <Label text="Enlace (opcional)"><input className={field} type="url" value={product.url || ''} onChange={(e) => set('url', e.target.value)} placeholder="https://…" /></Label>
            </div>
            <Label text="Descripción (opcional)"><textarea className={`${field} min-h-20`} value={product.description || ''} onChange={(e) => set('description', e.target.value)} placeholder="Para qué sirve, a quién le conviene, condiciones…" /></Label>
            <label className="flex min-h-11 items-center gap-2 text-sm text-zinc-700 dark:text-zinc-200">
                <input type="checkbox" className="h-4 w-4" checked={product.active !== false} onChange={(e) => set('active', e.target.checked)} /> Se vende actualmente
            </label>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <div className="flex flex-wrap justify-end gap-2">
                {onCancel && <Button type="button" variant="ghost" className="min-h-11" onClick={onCancel} disabled={pending}>Cancelar</Button>}
                <Button type="submit" className="min-h-11 gap-2" disabled={pending}>{pending ? 'Guardando…' : submitLabel}</Button>
            </div>
        </form>
    );
}

function ProductsEditor({ data }) {
    const saveProduct = useSaveProduct();
    const removeProduct = useRemoveProduct();
    const confirm = useConfirmDialog();
    const [editingId, setEditingId] = useState(null);
    const [adding, setAdding] = useState(false);
    const products = data?.products || [];
    const clientId = data?.client?.id;

    const save = async (productId, input) => {
        await saveProduct.mutateAsync({ clientId, productId, input });
        toast.success(productId ? 'Producto actualizado' : 'Producto agregado');
        setEditingId(null);
        setAdding(false);
    };
    const remove = async (product) => {
        const ok = await confirm({ title: `¿Borrar «${product.name}»?`, description: 'Si solo dejó de venderse, mejor desmarca «Se vende actualmente».', confirmLabel: 'Borrar' });
        if (!ok) return;
        try { await removeProduct.mutateAsync({ clientId, productId: product.id }); toast.success('Producto borrado'); }
        catch (failure) { console.error('[Conocimiento] No se pudo borrar el producto:', failure, failure.body); toast.error(failure.message); }
    };

    return (
        <div className="space-y-3">
            {!products.length && !adding && <p className="brain-type-help">Agrega los productos o servicios que más se preguntan. Bria los usa para responder precios y detalles.</p>}
            <ul className="space-y-2">
                {products.map((product) => (
                    <li key={product.id}>
                        {editingId === product.id ? (
                            <ProductForm initial={{ ...EMPTY_PRODUCT, ...product }} onSubmit={(input) => save(product.id, input)} onCancel={() => setEditingId(null)} pending={saveProduct.isPending} submitLabel="Guardar producto" />
                        ) : (
                            <div className="flex items-start gap-2 rounded-xl border border-zinc-200 p-3 dark:border-white/10">
                                <div className="min-w-0 flex-1">
                                    <p className="break-words text-sm font-medium text-zinc-900 dark:text-white">{product.name}{!product.active && <span className="ml-2 text-xs font-normal text-zinc-500">(no se vende)</span>}</p>
                                    <p className="brain-type-help break-words">{[product.price, product.category].filter(Boolean).join(' · ') || 'Sin precio ni categoría'}</p>
                                </div>
                                <button type="button" onClick={() => setEditingId(product.id)} className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-white/10" aria-label={`Editar ${product.name}`}>
                                    <Pencil className="h-4 w-4" aria-hidden="true" />
                                </button>
                                <button type="button" onClick={() => remove(product)} className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-destructive hover:bg-destructive/10" aria-label={`Borrar ${product.name}`}>
                                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                                </button>
                            </div>
                        )}
                    </li>
                ))}
            </ul>
            {adding ? (
                <ProductForm initial={EMPTY_PRODUCT} onSubmit={(input) => save(null, input)} onCancel={() => setAdding(false)} pending={saveProduct.isPending} submitLabel="Agregar producto" />
            ) : (
                <Button type="button" variant="outline" className="min-h-11 gap-2" onClick={() => { setAdding(true); setEditingId(null); }}>
                    <Plus className="h-4 w-4" aria-hidden="true" /> Agregar producto
                </Button>
            )}
        </div>
    );
}
