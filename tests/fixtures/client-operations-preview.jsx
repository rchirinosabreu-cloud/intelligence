import React, { createContext, useContext, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MotionConfig } from 'framer-motion';
import { Toaster, toast } from 'react-hot-toast';
import AppLayout from '@/components/layout/AppLayout';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { ThemeProvider } from '@/context/ThemeContext';
import { ConfirmDialogProvider } from '@/components/ui/ConfirmDialog';
import ClientAvatar from '@/components/ui/ClientAvatar';
import ClientsSection from '@/components/modules/Clients/operations/ClientsSection';
import ClientOperationPage from '@/components/modules/Clients/operations/ClientOperationPage';
import ClientOperationDialog from '@/components/modules/Clients/operations/ClientOperationDialog';
import { useNavigateFrom, usePageLabel } from '@/components/layout/BackToOrigin';
import { CLIENT_AGENCIES, OPERATION_LEVELS, evaluateClientOperation, labelOf } from '@/lib/clientOperations';
import { closeSnapshot } from '@/lib/monthlyClose';
import { markTaskTimingTutorialSeen, markTaskTimingTutorialAfternoonSeen } from '@/lib/taskTiming';
import { dashboardDemoUser } from './dashboardPreviewData';
import { TODAY, clients as demoClients, team } from './clientOperationsPreviewData';
import '@/index.css';
import 'react-datepicker/dist/react-datepicker.css';

// Muestra local de «Operación de clientes» (2 de octubre de 2026). Servida solo por
// scripts/preview-client-operations.js. Lo que se toca aquí vive en memoria y no se guarda.

const previousToken = localStorage.getItem('authToken');
if (previousToken && !previousToken.endsWith('.client-operations-local')) {
  throw new Error('Este origen ya tiene una sesión. Usa un puerto distinto para no sustituirla.');
}
localStorage.setItem('authToken', `e30.${btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 86400 }))}.client-operations-local`);
localStorage.setItem('currentUser', JSON.stringify(dashboardDemoUser));
markTaskTimingTutorialSeen(localStorage, dashboardDemoUser.id);
markTaskTimingTutorialAfternoonSeen(localStorage, dashboardDemoUser.id);
const dark = new URLSearchParams(location.search).has('dark');
document.documentElement.classList.toggle('dark', dark);
localStorage.setItem('theme', dark ? 'dark' : 'light');

// El mes siguiente al de hoy, que es desde donde congela una suspensión por cartera.
const nextCycleKey = (today) => {
  const [year, month] = today.split('-').map(Number);
  return month === 12 ? `${year + 1}-01` : `${year}-${String(month + 1).padStart(2, '0')}`;
};

const ClientsContext = createContext(null);

function ClientsStore({ children }) {
  const [clients, setClients] = useState(demoClients);
  const evaluated = useMemo(() => clients
    .map((client) => ({ client, evaluation: evaluateClientOperation(client, { today: TODAY }) }))
    .sort((a, b) => OPERATION_LEVELS.indexOf(a.evaluation.level) - OPERATION_LEVELS.indexOf(b.evaluation.level)
      || b.evaluation.reasons.length - a.evaluation.reasons.length
      || a.client.name.localeCompare(b.client.name, 'es')), [clients]);
  const update = (id, change) => setClients((list) => list.map((c) => (c.id === id ? change(c) : c)));
  const updateAll = (change) => setClients((list) => list.map(change));
  return <ClientsContext.Provider value={{ evaluated, update, updateAll }}>{children}</ClientsContext.Provider>;
}

// El directorio de siempre (hoy la tabla de Clientes, sin la columna de salud).
function Directory({ evaluated, onOpen }) {
  return (
    <section className="overflow-hidden rounded-3xl border border-zinc-200 bg-white dark:border-white/10 dark:bg-zinc-900">
      <ul className="divide-y divide-zinc-100 dark:divide-white/5">
        {[...evaluated].sort((a, b) => a.client.name.localeCompare(b.client.name, 'es')).map(({ client }) => (
          <li key={client.id}>
            <button type="button" onClick={() => onOpen(client)} className="flex min-h-11 w-full items-center gap-3 px-6 py-3 text-left hover:bg-zinc-50 dark:hover:bg-white/[0.03]">
              <ClientAvatar client={client} size={32} className="rounded-lg border border-zinc-200 dark:border-white/10" />
              <span className="min-w-0 flex-1 truncate font-semibold">{client.name}</span>
              <span className="text-xs text-zinc-500">{labelOf(CLIENT_AGENCIES, client.agency)}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function ClientsPage() {
  const { evaluated, updateAll } = useContext(ClientsContext);
  const navigate = useNavigate();
  const open = (client) => navigate(`/clientes/operacion/${client.slug}`);
  // La acción destacada vive en la persona: se actualiza en todos los clientes donde aparece.
  const saveHighlight = async (member, text) => {
    const patch = (m) => (m?.id === member.id ? { ...m, highlightedAction: text.trim() || null } : m);
    updateAll((c) => ({ ...c, projectManager: patch(c.projectManager), communityManager: patch(c.communityManager) }));
    toast.success(`Acción destacada de ${member.name} guardada (solo en la muestra).`);
  };
  return (
    <ClientsSection canManage evaluated={evaluated} team={team} onOpenClient={open} onSaveHighlight={saveHighlight}
      directory={<Directory evaluated={evaluated} onOpen={() => toast('Abriría el espacio de trabajo del cliente, como hoy.')} />}
      onNewClient={() => toast('En la muestra no se crean clientes.')} />
  );
}

function ClientPage() {
  const { slug } = useParams();
  const { evaluated, update } = useContext(ClientsContext);
  const [editing, setEditing] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const navigateFrom = useNavigateFrom();
  const found = evaluated.find(({ client }) => client.slug === slug);
  usePageLabel(found ? `Operación · ${found.client.name}` : null);
  if (!found) return <Navigate to="/clientes" replace />;
  const { client, evaluation } = found;

  const markPublished = (piece) => update(client.id, (c) => {
    const pieces = c.cycles.current.pieces.map((p) => (p.id === piece.id ? { ...p, status: 'PUBLICADO', markedByHand: true, previousStatus: p.status } : p));
    const published = pieces.filter((p) => p.status === 'PUBLICADO').length;
    const overdue = pieces.filter((p) => p.date < TODAY && p.status !== 'PUBLICADO').length;
    const r = c.cycles.current.reached;
    const lift = (n) => Math.max(n, published);
    return { ...c, cycles: { ...c.cycles, current: { ...c.cycles.current, pieces, overdueItems: overdue, reached: { redactada: lift(r.redactada), disenada: lift(r.disenada), aprobada: lift(r.aprobada), programada: lift(r.programada), publicada: published } } } };
  });
  // El informe y el cierre de un mes, en el mes en curso o en el historial (29 de octubre de 2026).
  const patchMonth = (month, patch) => update(client.id, (c) => {
    const apply = (m) => (m && m.label === month.label ? { ...m, ...patch(m) } : m);
    return { ...c, history: (c.history || []).map(apply), serviceCloses: c.serviceCloses?.map(apply), cycles: { ...c.cycles, current: apply(c.cycles.current), previous: apply(c.cycles.previous) } };
  });
  const saveReport = (month, data) => patchMonth(month, (m) => {
    const sent = data.status === 'ENVIADO';
    const already = m.report?.status === 'ENVIADO';
    return { report: { status: data.status, link: data.link || null, note: data.note || null, updatedAt: TODAY,
      deliveredAt: sent ? (already ? m.report.deliveredAt : TODAY) : null, by: dashboardDemoUser.name } };
  });
  const confirmClose = (month, note) => patchMonth(month, (m) => ({
    close: { closedAt: TODAY, by: dashboardDemoUser.name, note: note || null, snapshot: closeSnapshot(m, { monthlyReport: Boolean(client.contract?.monthlyReport) }) },
  }));

  return (
    <>
      <ClientOperationPage client={client} evaluation={evaluation} today={TODAY} canManage
        confirmCloseStart={searchParams.get('action') === 'confirm-close' ? searchParams.get('ciclo') : null}
        onConfirmCloseRequested={() => setSearchParams({}, { replace: true })}
        currentUserId={dashboardDemoUser.id} isAdmin
        onAddObservation={async (text) => {
          const note = { id: `nota-${Date.now()}`, text, date: TODAY, by: dashboardDemoUser.name, source: 'MANUAL', label: null, authorId: dashboardDemoUser.id };
          update(client.id, (c) => ({ ...c, observations: [note, ...(c.observations || [])], latestObservation: { text, date: TODAY, by: dashboardDemoUser.name } }));
          toast.success('Observación guardada (solo en la muestra).');
        }}
        onDeleteObservation={async (observation) => {
          update(client.id, (c) => {
            const observations = (c.observations || []).filter((o) => o.id !== observation.id);
            return { ...c, observations, latestObservation: observations[0] ? { text: observations[0].text, date: observations[0].date, by: observations[0].by } : null };
          });
        }}
        onEditProfile={() => setEditing(true)}
        onMarkPublished={(piece) => { markPublished(piece); toast.success(`«${piece.title}» quedó como publicada.`); }}
        onUndoPublished={(piece) => {
          update(client.id, (c) => {
            const pieces = c.cycles.current.pieces.map((p) => (p.id === piece.id ? { ...p, status: p.previousStatus, markedByHand: false } : p));
            const published = pieces.filter((p) => p.status === 'PUBLICADO').length;
            const overdue = pieces.filter((p) => p.date < TODAY && p.status !== 'PUBLICADO').length;
            return { ...c, cycles: { ...c.cycles, current: { ...c.cycles.current, pieces, overdueItems: overdue, reached: { ...c.cycles.current.reached, publicada: published } } } };
          });
          toast.success(`«${piece.title}» volvió a su estado anterior (solo en la muestra).`);
        }}
        onSaveReport={async (month, data) => { saveReport(month, data); toast.success(`Informe de ${month.label.toLowerCase()} actualizado.`); }}
        onReopenClose={async (month) => { patchMonth(month, () => ({ close: null })); toast.success(`Cierre de ${month.label.toLowerCase()} reabierto.`); }}
        onRefreshExternalPlan={async () => { toast.success('Hoja de MIO leída.'); }}
        onAuthorizeWork={async ({ until, reason }) => {
          update(client.id, (c) => ({ ...c, workAuthorization: { until, reason, byName: dashboardDemoUser.name, at: TODAY } }));
          toast.success('Autorización guardada.');
        }}
        onSuspend={async ({ authorizedBy, reason }) => {
          update(client.id, (c) => ({ ...c, suspension: { id: 's-1', fromCycle: nextCycleKey(TODAY), suspendedOn: TODAY, authorizedBy, reason } }));
          toast.success('Cliente suspendido por cartera.');
        }}
        onLiftSuspension={async () => {
          update(client.id, (c) => ({ ...c, suspension: null }));
          toast.success('Suspensión levantada.');
        }}
        onConfirmClose={async (month, note) => { confirmClose(month, note); toast.success(`Cierre de ${month.label.toLowerCase()} confirmado.`); }}
        onOpenPlan={() => navigateFrom(`/parrillas/plan-${client.slug}`)}
        onOpenPiece={(path) => navigateFrom(path)}
        onNewTask={() => toast(`Abriría «Nueva tarea» con ${client.name} ya elegido.`)}
        onOpenWorkspace={() => toast('Abriría el espacio de trabajo del cliente, como hoy.')} />
      {editing && (
        <ClientOperationDialog client={client} team={team} onClose={() => setEditing(false)}
          onSave={async ({ projectManagerId, communityManagerId, renew: _renew, contract, ...profile }) => {
            const member = (id) => team.find((m) => m.id === id) || null;
            update(client.id, (c) => ({ ...c, ...profile, contract, projectManager: member(projectManagerId), communityManager: member(communityManagerId) }));
            setEditing(false);
            toast.success('Ficha guardada (solo en la muestra).');
          }} />
      )}
    </>
  );
}

// El destino de un viaje (30 de octubre de 2026): en la muestra no hay editor de parrillas, solo una pantalla a la que
// llegar para ver «Volver a …» arriba.
function Destination() {
  return (
    <section data-preview-destination className="rounded-2xl border border-zinc-200 bg-white p-6 dark:border-white/10 dark:bg-zinc-900">
      <h1 className="text-xl font-semibold">Parrilla (muestra)</h1>
      <p className="mt-2 text-sm text-zinc-500">Aquí estaría el editor de la parrilla, con la pieza abierta.</p>
    </section>
  );
}

// Como en App.jsx: la plataforma solo se pinta con la sesión ya cargada.
function SignedIn({ children }) {
  const { currentUser, isLoading } = useAuth();
  if (isLoading || !currentUser) return <div className="flex min-h-screen items-center justify-center text-sm text-zinc-500">Cargando…</div>;
  return children;
}

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } });

createRoot(document.getElementById('root')).render(
  <MotionConfig reducedMotion="user">
    <ConfirmDialogProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <ThemeProvider>
            <BrowserRouter>
              <ClientsStore>
                <Routes>
                  <Route path="*" element={<SignedIn>
                    <AppLayout>
                      <Routes>
                        <Route path="/clientes" element={<ClientsPage />} />
                        <Route path="/clientes/operacion/:slug" element={<ClientPage />} />
                        <Route path="/parrillas/*" element={<Destination />} />
                        <Route path="*" element={<Navigate to="/clientes" replace />} />
                      </Routes>
                    </AppLayout>
                  </SignedIn>} />
                </Routes>
              </ClientsStore>
              <Toaster position="top-right" toastOptions={{ className: 'dark:bg-zinc-900 dark:text-zinc-100 dark:border-zinc-800 border' }} />
            </BrowserRouter>
          </ThemeProvider>
        </AuthProvider>
      </QueryClientProvider>
    </ConfirmDialogProvider>
  </MotionConfig>
);
