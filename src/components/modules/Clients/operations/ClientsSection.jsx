import { useAgency } from '@/context/AgencyContext';
import React from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import PageHeader from '@/components/ui/PageHeader';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Activity, Plus, Users, Building2, Loader2, CalendarDays, Palette } from '@/components/ui/icons';
import ClientOperationsBoard from './ClientOperationsBoard';
import ProductionDaysBoard from './ProductionDaysBoard';
import TeamLoadView from './TeamLoadView';
import BrandsBoard from '../../Brands/Brands';

// Clientes con pestañas (Rodny, 2 de octubre de 2026: «puede crearse más bien un tab»). «Operación»,
// «Jornadas» y «Equipo» solo los ven administradores y project managers; el resto ve Directorio y Marcas.

// «Jornadas» (12 de noviembre de 2026) reemplaza el Excel «Seguimiento jornadas de producción».
// «Marcas» (18 de noviembre de 2026) la ve todo el que entra a Clientes, no solo dirección: por eso quien no
// es manager tiene también pestañas, Directorio y Marcas.
const MANAGER_TABS = ['operacion', 'jornadas', 'equipo', 'directorio', 'marcas'];
const MEMBER_TABS = ['directorio', 'marcas'];
const TRIGGER = 'flex flex-1 items-center gap-2 rounded-xl py-2';
const Loading = () => <div className="flex min-h-[30vh] items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-brand-cyan" /></div>;
const LoadError = ({ text }) => <p role="alert" className="brain-alert-surface rounded-xl p-4 text-sm">{text}</p>;

export default function ClientsSection({ canManage, canEdit = false, evaluated, team, directory, loading = false, error = '', onOpenClient, onNewClient, onSaveHighlight }) {
  const installation = useAgency();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const tabs = canManage ? MANAGER_TABS : MEMBER_TABS;
  const fallback = tabs[0];
  const tab = tabs.includes(searchParams.get('tab')) ? searchParams.get('tab') : fallback;
  const selectTab = (value) => {
    const next = new URLSearchParams(searchParams);
    if (value === fallback) next.delete('tab'); else next.set('tab', value);
    if (value !== 'marcas') { next.delete('cliente'); next.delete('marcasArchivadas'); }
    setSearchParams(next, { replace: true, state: location.state });
  };
  // Un error de lectura nunca se presenta como «todo al día»: se dice y no se pinta el tablero.
  const body = (view) => (error ? <LoadError text={error} /> : loading ? <Loading /> : view);

  return (
    <div className="space-y-6 pb-20 animate-in fade-in duration-200">
      {/* «Nuevo cliente» solo a quien el servidor se lo va a aceptar: a los demás se les ofrecía el
          formulario entero para terminar en un 403 (Rodny, 12 de noviembre de 2026). */}
      <PageHeader title="Clientes" subtitle={canManage ? 'Cómo va cada cliente este mes, calculado con sus parrillas y sus tareas.' : `Tus clientes y los de ${installation.originalBrand ? 'la agencia' : installation.name}, con su espacio de trabajo y su parrilla del mes.`}>
        {canEdit && <Button onClick={onNewClient} size="lg"><Plus className="mr-2 h-4 w-4" />Nuevo cliente</Button>}
      </PageHeader>

      {canManage ? (
        <Tabs value={tab} onValueChange={selectTab} className="w-full">
          <TabsList className="mb-6 flex h-auto w-full max-w-2xl flex-wrap justify-start gap-1 rounded-2xl border border-zinc-200 bg-zinc-100 p-1 dark:border-zinc-800 dark:bg-zinc-800/50">
            <TabsTrigger value="operacion" className={TRIGGER}><Activity className="h-4 w-4" />Operación</TabsTrigger>
            <TabsTrigger value="jornadas" className={TRIGGER}><CalendarDays className="h-4 w-4" />Jornadas</TabsTrigger>
            <TabsTrigger value="equipo" className={TRIGGER}><Users className="h-4 w-4" />Equipo</TabsTrigger>
            <TabsTrigger value="directorio" className={TRIGGER}><Building2 className="h-4 w-4" />Directorio</TabsTrigger>
            <TabsTrigger value="marcas" className={TRIGGER}><Palette className="h-4 w-4" />Marcas</TabsTrigger>
          </TabsList>
          <TabsContent value="operacion" className="outline-none">{body(<ClientOperationsBoard evaluated={evaluated} team={team} onOpenClient={onOpenClient} />)}</TabsContent>
          <TabsContent value="jornadas" className="outline-none">{tab === 'jornadas' && <ProductionDaysBoard />}</TabsContent>
          <TabsContent value="equipo" className="outline-none">{body(<TeamLoadView evaluated={evaluated} onOpenClient={onOpenClient} onSaveHighlight={onSaveHighlight} />)}</TabsContent>
          <TabsContent value="directorio" className="outline-none">{directory}</TabsContent>
          <TabsContent value="marcas" className="outline-none">{tab === 'marcas' && <BrandsBoard />}</TabsContent>
        </Tabs>
      ) : (
        <Tabs value={tab} onValueChange={selectTab} className="w-full">
          <TabsList className="mb-6 flex h-auto w-full max-w-md flex-wrap justify-start gap-1 rounded-2xl border border-zinc-200 bg-zinc-100 p-1 dark:border-zinc-800 dark:bg-zinc-800/50">
            <TabsTrigger value="directorio" className={TRIGGER}><Building2 className="h-4 w-4" />Directorio</TabsTrigger>
            <TabsTrigger value="marcas" className={TRIGGER}><Palette className="h-4 w-4" />Marcas</TabsTrigger>
          </TabsList>
          <TabsContent value="directorio" className="outline-none">{directory}</TabsContent>
          <TabsContent value="marcas" className="outline-none">{tab === 'marcas' && <BrandsBoard />}</TabsContent>
        </Tabs>
      )}
    </div>
  );
}
