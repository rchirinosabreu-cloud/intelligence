import React from 'react';
import { toast } from 'react-hot-toast';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { useConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Loader2, MessageCircle, Info, Check } from '@/components/ui/icons';
import { FacebookLogo, InstagramLogo } from '@/components/ui/SocialBrandLogos';
import { useCrmMetaChannel, useStartMetaChannel, useDisconnectMetaChannel } from './crmApi';
import { formatDateTime } from './crmPresentation';

// Por dónde entran los prospectos al CRM (4 de diciembre de 2026): WhatsApp, y la página de Facebook con su Instagram
// para mensajes directos y formularios de anuncios. Quien administra conecta la página entrando con Facebook; cada
// agencia conecta la suya.

const Row = ({ icon, title, detail, state, children }) => (
  <li className="flex flex-col gap-3 rounded-xl border border-zinc-200 p-3 sm:flex-row sm:items-center sm:justify-between dark:border-zinc-800">
    <div className="flex min-w-0 items-start gap-3">
      <span className="mt-0.5 shrink-0">{icon}</span>
      <div className="min-w-0">
        <p className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">{title}</p>
        {detail && <p className="break-words text-xs text-zinc-500 dark:text-zinc-400">{detail}</p>}
        {state}
      </div>
    </div>
    {children && <div className="flex shrink-0 gap-2">{children}</div>}
  </li>
);

const On = ({ children }) => <p className="mt-1 flex items-center gap-1 text-xs font-medium text-brand-green-deep dark:text-brand-green"><Check className="h-3.5 w-3.5" /> {children}</p>;
const Off = ({ children }) => <p className="mt-1 flex items-start gap-1 text-xs text-zinc-500 dark:text-zinc-400"><Info className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {children}</p>;

const CrmChannelsDialog = ({ open, onOpenChange, canManage = false }) => {
  const { data, isLoading, error } = useCrmMetaChannel({ enabled: open });
  const start = useStartMetaChannel({
    onSuccess: ({ url }) => { window.location.assign(url); },
    onError: failure => toast.error(failure.message)
  });
  const disconnect = useDisconnectMetaChannel({
    onSuccess: () => toast.success('La página quedó desconectada del CRM.'),
    onError: failure => toast.error(failure.message)
  });
  const confirm = useConfirmDialog();
  const askDisconnect = async () => {
    const accepted = await confirm({
      title: 'Desconectar la página',
      description: 'Dejarán de entrar al CRM los mensajes de Messenger, los de Instagram y los formularios de anuncios. Lo que ya está en el CRM se conserva y puedes volver a conectarla cuando quieras.',
      confirmLabel: 'Desconectar',
      tone: 'danger'
    });
    if (accepted) disconnect.mutate();
  };
  const channel = data?.channel || null;
  const messagesOn = Boolean(channel?.subscribedFields?.includes('messages'));
  const connectButton = canManage && data?.configured && (
    <Button type="button" variant={channel ? 'outline' : 'default'} size="sm" className="w-full sm:w-auto" disabled={start.isPending} onClick={() => start.mutate()} data-crm-meta-connect>
      {start.isPending && <Loader2 className="h-4 w-4 animate-spin" />} {channel ? 'Cambiar página' : 'Conectar con Facebook'}
    </Button>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg dark:bg-zinc-900" data-crm-channels>
        <DialogHeader>
          <DialogTitle>Canales del CRM</DialogTitle>
          <DialogDescription>Por dónde entran los prospectos. Quien escribe queda como oportunidad, Bria le responde y el equipo sigue desde la ficha.</DialogDescription>
        </DialogHeader>
        {isLoading && <p className="flex items-center gap-2 py-4 text-sm text-zinc-500"><Loader2 className="h-4 w-4 animate-spin" /> Revisando los canales…</p>}
        {error && <p className="rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive">{error.message}</p>}
        {!isLoading && !error && (
          <ul className="space-y-2">
            <Row icon={<MessageCircle className="h-5 w-5 text-brand-green-deep dark:text-brand-green" />} title="WhatsApp" detail="El número de Bria. Se configura en el servidor." state={<On>Recibe mensajes</On>} />
            <Row
              icon={<FacebookLogo className="h-5 w-5" />}
              title={channel ? channel.pageName : 'Página de Facebook (Messenger)'}
              detail={channel ? `Conectada el ${formatDateTime(channel.connectedAt)}` : 'Mensajes de la página y formularios de sus anuncios.'}
              state={channel
                ? <>
                    {messagesOn ? <On>Recibe mensajes de Messenger</On> : <Off>{channel.lastError || 'Meta no suscribió la página a los mensajes. Vuelve a conectarla.'}</Off>}
                    {messagesOn && (channel.formsActive ? <On>Recibe formularios de anuncios</On> : <Off>Los formularios de anuncios no están activos: falta el permiso de formularios en la app de Meta.</Off>)}
                  </>
                : !data?.configured
                  ? <Off>Falta configurar la app de Meta del CRM en el servidor.</Off>
                  : <Off>Sin conectar.</Off>}
            >
              {connectButton}
              {canManage && channel && (
                <Button type="button" variant="ghost" size="sm" className="w-full text-destructive sm:w-auto" disabled={disconnect.isPending} onClick={askDisconnect} data-crm-meta-disconnect>
                  Desconectar
                </Button>
              )}
            </Row>
            <Row
              icon={<InstagramLogo className="h-5 w-5" />}
              title={channel?.instagram?.username ? `@${channel.instagram.username}` : 'Instagram'}
              detail="Mensajes directos de la cuenta profesional vinculada a la página."
              state={channel?.instagram && messagesOn ? <On>Recibe mensajes directos</On> : <Off>{channel?.instagram ? 'Sin avisos de mensajes: vuelve a conectar la página.' : channel ? 'La página no tiene un Instagram profesional vinculado.' : 'Se conecta junto con la página.'}</Off>}
            />
          </ul>
        )}
        {/* La app de Meta es la misma de las redes de los clientes: si en Meta se marca una sola página, la cuenta
            pierde el acceso a las demás y los espacios de los clientes dejan de verlas (4 de diciembre de 2026). */}
        {canManage && data?.configured && (
          <p className="flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-500/10 dark:text-amber-200" data-crm-meta-all-pages>
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>Al conectar, en Meta elige <strong>todas las páginas actuales y futuras</strong>. Si marcas solo una, los espacios de los clientes dejan de ver sus páginas. Aquí eliges después cuál usa el CRM.</span>
          </p>
        )}
        {!canManage && <p className="text-xs text-zinc-500 dark:text-zinc-400">Solo administradores y project managers conectan o cambian la página.</p>}
      </DialogContent>
    </Dialog>
  );
};

export default CrmChannelsDialog;
