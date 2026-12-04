import React, { useEffect, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { useNavigateFrom } from '@/components/layout/BackToOrigin';
import PageHeader from '@/components/ui/PageHeader';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { toast } from 'react-hot-toast';
import { LayoutDashboard, ListTodo, CalendarClock, BarChart3, Plus, Link2, Bell, MessageCircle } from '@/components/ui/icons';
import { useAuth } from '@/context/AuthContext';
import { readCrmFilters, writeCrmFilters } from '@/lib/crmFilterSession';
import { useCrmFollowUpAlertDays, useCrmTeam } from './crmApi';
import CrmFollowUpAlertSettings from './CrmFollowUpAlertSettings';
import CrmChannelsDialog from './CrmChannelsDialog';
import CrmDashboard from './CrmDashboard';
import CrmLeadList from './CrmLeadList';
import CrmFollowUps from './CrmFollowUps';
import CrmLeadForm from './CrmLeadForm';

const TABS = ['dashboard', 'oportunidades', 'seguimientos', 'reportes'];

const CrmLayout = () => {
  const { currentUser } = useAuth();
  const navigateFrom = useNavigateFrom();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = TABS.includes(searchParams.get('tab')) ? searchParams.get('tab') : 'dashboard';
  const [filters, setFilters] = useState(() => {
    const saved = readCrmFilters(window.sessionStorage, currentUser);
    // El aviso que resume varias alertas comerciales abre el CRM filtrado en ellas (?silence=SIN_RESPUESTA|REVISION).
    const silence = searchParams.get('silence');
    return ['SIN_RESPUESTA', 'REVISION'].includes(silence) ? { ...saved, silence } : saved;
  });
  const [creating, setCreating] = useState(false);
  const [alertSettingsOpen, setAlertSettingsOpen] = useState(false);
  // Al volver de conectar la página (?canales=1) se abre la ventana de canales para ver cómo quedó.
  const [channelsOpen, setChannelsOpen] = useState(() => searchParams.get('canales') === '1');
  const { data: team = [] } = useCrmTeam();
  // Los días de las alertas comerciales los cambia un administrador (el servidor lo vuelve a comprobar).
  const isAdmin = currentUser?.role === 'ADMIN';
  const canManageChannels = ['ADMIN', 'PROJECT_MANAGER'].includes(String(currentUser?.role || '').toUpperCase());
  const { data: alertDays } = useCrmFollowUpAlertDays();

  useEffect(() => { writeCrmFilters(window.sessionStorage, currentUser, filters); }, [filters, currentUser]);
  // El aviso de regreso se usa una sola vez: se quita de la dirección para que el CRM no vuelva a abrir la ventana.
  useEffect(() => {
    if (searchParams.get('canales') !== '1') return;
    const next = new URLSearchParams(searchParams);
    next.delete('canales');
    setSearchParams(next, { replace: true, state: location.state });
  }, [searchParams, setSearchParams, location.state]);

  const requestLink = `${window.location.origin}/solicitud`;
  const copyRequestLink = async () => {
    try {
      await navigator.clipboard.writeText(requestLink);
      toast.success('Enlace del formulario copiado. Envíalo a tu prospecto.');
    } catch {
      window.prompt('Copia el enlace del formulario:', requestLink);
    }
  };

  const selectTab = value => {
    const next = new URLSearchParams(searchParams);
    if (value === 'dashboard') next.delete('tab'); else next.set('tab', value);
    setSearchParams(next, { replace: true, state: location.state });
  };

  return (
    <div className="space-y-6">
      <PageHeader title="CRM comercial" subtitle="Bitácora SDR de Brain Studio: cada oportunidad con su siguiente paso.">
        {/* En el celular los dos secundarios van en una fila y «Nueva oportunidad» queda a lo ancho debajo. */}
        <div className="flex gap-2 sm:contents">
          <Button variant="outline" onClick={copyRequestLink} className="flex min-w-0 flex-1 items-center gap-2 rounded-xl sm:flex-none" title={requestLink} data-crm-copy-link>
            <Link2 className="h-4 w-4 shrink-0" /> <span className="truncate"><span className="sm:hidden">Copiar formulario</span><span className="hidden sm:inline">Copiar enlace del formulario</span></span>
          </Button>
          {/* En el celular, Canales y Alertas van solo con su ícono para que «Copiar formulario» se lea completo. */}
          <Button variant="outline" onClick={() => setChannelsOpen(true)} className="flex h-10 w-10 shrink-0 items-center justify-center gap-2 rounded-xl p-0 sm:h-auto sm:w-auto sm:px-4" aria-label="Canales" title="Canales del CRM" data-crm-channels-open>
            <MessageCircle className="h-4 w-4" /> <span className="hidden sm:inline">Canales</span>
          </Button>
          {isAdmin && (
            <Button variant="outline" onClick={() => setAlertSettingsOpen(true)} className="flex h-10 w-10 shrink-0 items-center justify-center gap-2 rounded-xl p-0 sm:h-auto sm:w-auto sm:px-4" aria-label="Alertas" title="Alertas comerciales" data-crm-alert-settings-open>
              <Bell className="h-4 w-4" /> <span className="hidden sm:inline">Alertas</span>
            </Button>
          )}
        </div>
        <Button onClick={() => setCreating(true)} className="flex items-center gap-2 rounded-xl">
          <Plus className="h-4 w-4" /> Nueva oportunidad
        </Button>
      </PageHeader>

      <Tabs value={tab} onValueChange={selectTab} className="w-full">
        <TabsList className="mb-6 flex h-auto w-full max-w-2xl flex-wrap justify-start gap-1 rounded-2xl border border-zinc-200 bg-zinc-100 p-1 dark:border-zinc-800 dark:bg-zinc-800/50">
          <TabsTrigger value="dashboard" className="flex flex-1 items-center gap-2 rounded-xl py-2"><LayoutDashboard className="h-4 w-4" /> Dashboard</TabsTrigger>
          <TabsTrigger value="oportunidades" className="flex flex-1 items-center gap-2 rounded-xl py-2"><ListTodo className="h-4 w-4" /> Oportunidades</TabsTrigger>
          <TabsTrigger value="seguimientos" className="flex flex-1 items-center gap-2 rounded-xl py-2"><CalendarClock className="h-4 w-4" /> Seguimientos</TabsTrigger>
          <TabsTrigger value="reportes" disabled title="Reportes llegan en la fase 2" className="flex flex-1 items-center gap-2 rounded-xl py-2">
            <BarChart3 className="h-4 w-4" /> Reportes
            <span className="hidden rounded-full bg-zinc-200 px-1.5 py-0.5 text-xs font-medium text-zinc-500 dark:bg-zinc-700 dark:text-zinc-300 sm:inline">Fase 2</span>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="dashboard" className="outline-none animate-in fade-in slide-in-from-bottom-2 duration-300">
          <CrmDashboard filters={filters} onFiltersChange={setFilters} team={team} onOpenLead={id => navigateFrom(`/crm/oportunidades/${id}`)} onShowTab={selectTab} />
        </TabsContent>
        <TabsContent value="oportunidades" className="outline-none animate-in fade-in slide-in-from-bottom-2 duration-300">
          <CrmLeadList filters={filters} onFiltersChange={setFilters} team={team} onOpenLead={id => navigateFrom(`/crm/oportunidades/${id}`)} onCreate={() => setCreating(true)} />
        </TabsContent>
        <TabsContent value="seguimientos" className="outline-none animate-in fade-in slide-in-from-bottom-2 duration-300">
          <CrmFollowUps filters={filters} onFiltersChange={setFilters} team={team} onOpenLead={id => navigateFrom(`/crm/oportunidades/${id}`)} />
        </TabsContent>
      </Tabs>

      {channelsOpen && <CrmChannelsDialog open onOpenChange={setChannelsOpen} canManage={canManageChannels} />}
      {alertSettingsOpen && <CrmFollowUpAlertSettings open onOpenChange={setAlertSettingsOpen} current={alertDays} />}
      <CrmLeadForm open={creating} onOpenChange={setCreating} team={team} onSaved={lead => { setCreating(false); navigateFrom(`/crm/oportunidades/${lead.id}`); }} />
    </div>
  );
};

export default CrmLayout;
