import React from 'react';
import { createRoot } from 'react-dom/client';
import { Toaster } from 'react-hot-toast';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ClientKnowledgeWidget from '@/components/modules/ClientKnowledge/ClientKnowledgeWidget';
import { Card } from '@/components/ui/Card';
import { ConfirmDialogProvider } from '@/components/ui/ConfirmDialog';
import { knowledgeCompleteness, normalizeKnowledgeInput, normalizeProductInput } from '@/lib/clientKnowledge';
import '@/index.css';

// Muestra local del widget «Conocimiento del cliente» (4 de diciembre de 2026): la API vive en memoria en esta
// página. `?vacio` lo abre sin datos; `?dark` en modo oscuro; `?editar` abre el editor.
const params = new URLSearchParams(location.search);
if (params.has('dark')) document.documentElement.classList.add('dark');
const client = { id: 'c-ejemplo', name: 'Cliente de ejemplo', slug: 'cliente-de-ejemplo' };
let revision = 1;
let sections = params.has('vacio') ? {} : {
    negocio: { text: 'Empresa de energía solar para empresas medianas en Bogotá y Medellín. Vende e instala sistemas fotovoltaicos con financiación a 5 años. Meta 2027: 40 instalaciones industriales.', status: 'APROBADO', source: 'Bria, desde reuniones, documentos y correos: Arranque; Propuesta 2026', updatedByName: 'Bria' },
    publico: { text: '- Gerentes de planta y administradores de bodegas.\n- Deciden con el área financiera; piden casos con cifras.', status: 'APROBADO', source: 'Bria, desde reuniones: Arranque', updatedByName: 'Bria' },
    comunica: { text: 'Ahorro medible en la factura, respaldo técnico y cero inversión inicial.\nNunca decir «gratis» ni prometer porcentajes exactos de ahorro.', status: 'APROBADO', source: 'Bria, desde parrillas: septiembre a noviembre', updatedByName: 'Bria' },
    estrategia: { text: 'Diciembre: campaña de cierre de año para empresas que quieren deducir la inversión en 2026. Prioridad: casos de éxito en video, que duplicaron el alcance en octubre.', status: 'APROBADO', source: 'Bria, desde análisis de resultados y reuniones', updatedByName: 'Bria' },
    competencia: { text: 'Compite con instaladores grandes que ofrecen precio más bajo sin mantenimiento incluido.', status: 'APROBADO', source: 'Bria, desde documentos y correos: Correo de propuesta', updatedByName: 'Bria' }
};
let products = params.has('vacio') ? [] : [
    { id: 'p1', name: 'Sistema solar 30 kWp', price: 'COP 98.000.000', category: 'Industrial', url: 'https://example.com/30', description: 'Para bodegas y plantas pequeñas.', active: true },
    { id: 'p2', name: 'Mantenimiento anual', price: 'COP 2.400.000', category: 'Servicios', description: null, url: null, active: true }
];
const body = () => ({ client, knowledge: !params.has('nuevo') ? { id: 'k1', sections, strategyFrom: '2026-12-01', strategyUntil: '2026-12-31', revision } : null, products, completeness: knowledgeCompleteness(sections, products), canEdit: true });
const realFetch = window.fetch;
window.fetch = async (url, options = {}) => {
    const path = new URL(url, location.origin).pathname;
    if (!path.startsWith('/api/client-knowledge')) return realFetch(url, options);
    const input = options.body ? JSON.parse(options.body) : {};
    const ok = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
    if (options.method === 'PUT' && /\/products\//.test(path)) { const pid = path.split('/').pop(); const { product, problems } = normalizeProductInput(input); if (problems.length) return ok({ error: problems[0] }, 400); products = products.map((p) => (p.id === pid ? { ...p, ...product } : p)); }
    else if (options.method === 'POST' && path.endsWith('/products')) { const { product, problems } = normalizeProductInput(input); if (problems.length) return ok({ error: problems[0] }, 400); products = [...products, { ...product, id: `p${Date.now()}` }]; }
    else if (options.method === 'DELETE') { const pid = path.split('/').pop(); products = products.filter((p) => p.id !== pid); }
    else if (options.method === 'POST' && path.endsWith('/draft')) { await new Promise((r) => setTimeout(r, params.has('lento') ? 60000 : 600)); sections = { ...sections, publico: { text: 'Gerentes de planta y administradores de bodegas en Bogotá.', status: 'BORRADOR', source: 'Bria, desde reuniones: Arranque', updatedByName: 'Bria' } }; revision += 1; return ok({ ...body(), draft: { written: ['publico'], sources: 5 } }); }
    else if (options.method === 'POST' && path.endsWith('/approve')) { const key = path.split('/').at(-2); sections = { ...sections, [key]: { ...sections[key], status: 'APROBADO' } }; revision += 1; }
    else if (options.method === 'PUT') { const { knowledge, problems } = normalizeKnowledgeInput(input); if (problems.length) return ok({ error: problems[0] }, 400); sections = knowledge.sections; revision += 1; }
    return ok(body());
};

const Placeholder = ({ title, lines = 3 }) => (
    <Card className="h-full w-full p-6"><h3 className="brain-type-section mb-3">{title}</h3>{Array.from({ length: lines }).map((_, i) => <div key={i} className="mb-2 h-3 rounded bg-zinc-100 dark:bg-white/10" style={{ width: `${90 - i * 15}%` }} />)}</Card>
);

createRoot(document.getElementById('root')).render(
    <QueryClientProvider client={new QueryClient()}>
        <ConfirmDialogProvider>
            <main className="min-h-screen bg-background p-4 text-foreground sm:p-8">
                <div className="mx-auto grid w-full max-w-7xl grid-cols-1 gap-6 lg:grid-cols-3">
                    <div className="flex flex-col lg:col-span-2"><ClientKnowledgeWidget client={client} /></div>
                    <div className="flex flex-col gap-6 lg:col-span-1 lg:self-start">
                        <Placeholder title="Redes conectadas" lines={3} />
                        <Placeholder title="Identidad de marca" lines={9} />
                    </div>
                    <div className="flex flex-col lg:col-span-2"><Placeholder title="Pendientes" lines={10} /></div>
                    <div className="flex flex-col lg:col-span-1"><Placeholder title="Enlaces clave" lines={4} /></div>
                </div>
            </main>
            <Toaster />
        </ConfirmDialogProvider>
    </QueryClientProvider>
);
