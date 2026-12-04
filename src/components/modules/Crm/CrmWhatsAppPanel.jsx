import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { toast } from 'react-hot-toast';
import { Button } from '@/components/ui/button';
import { MessageCircle, SendMessage, Check, AlertCircle, Loader2, Megaphone, Clock, ShieldCheck, Sparkles, ArrowLeft, ExpandView, ChevronDown } from '@/components/ui/icons';
import { cn } from '@/lib/utils';
import { useCrmWhatsApp, useSendWhatsApp, useSetWhatsAppBria } from './crmApi';
import { formatDateTime } from './crmPresentation';
import { agencyTimeZone } from '@/lib/agencyTime';

// La conversación de WhatsApp de un prospecto (26 de noviembre de 2026): lo que escribió, la bienvenida de Bria y lo
// que respondió el equipo, con su estado de entrega. Se responde aquí mismo dentro de las 24 horas que deja Meta.
// Desde el 4 de diciembre de 2026 también las de Instagram y Messenger: el mismo panel con el nombre del canal.

const formatClock = value => new Intl.DateTimeFormat('es-CO', { hour: 'numeric', minute: '2-digit', timeZone: agencyTimeZone() }).format(value);
const formatTime = value => (value ? formatClock(new Date(value)) : '');

/** ✓ enviado · ✓✓ entregado · ✓✓ en color leído · aviso si falló. */
export const DeliveryStatus = ({ status }) => {
  if (!status) return null;
  if (status === 'FAILED') return <span className="inline-flex items-center gap-1 text-destructive" title="No se entregó"><AlertCircle className="h-3 w-3" /> No se entregó</span>;
  const label = { SENT: 'Enviado', DELIVERED: 'Entregado', READ: 'Leído' }[status] || status;
  const double = status === 'DELIVERED' || status === 'READ';
  return (
    <span className={cn('inline-flex items-center', status === 'READ' ? 'text-brand-cyan-deep dark:text-brand-cyan' : 'text-zinc-400')} title={label} aria-label={label}>
      <Check className="h-3 w-3" />
      {double && <Check className="-ml-1.5 h-3 w-3" />}
    </span>
  );
};

const authorLabel = message => {
  if (message.direction === 'IN') return null;
  if (message.author === 'BRIA') return 'Bria';
  return message.authorName || 'Equipo';
};

/** *negrita* de WhatsApp, como se ve en el teléfono. */
export const withBold = text => String(text || '').split(/(\*[^*\n]+\*)/g).map((part, index) => (
  /^\*[^*\n]+\*$/.test(part) ? <strong key={index} className="font-semibold">{part.slice(1, -1)}</strong> : part
));

const Bubble = ({ message, bold = true }) => {
  const mine = message.direction === 'OUT';
  return (
    <li className={cn('flex', mine ? 'justify-end' : 'justify-start')} data-wa-message={message.direction}>
      <div className={cn(
        'max-w-[85%] rounded-2xl px-3.5 py-2 text-sm leading-6 shadow-sm sm:max-w-[75%]',
        mine
          ? 'rounded-br-md bg-brand-cyan/10 text-zinc-900 ring-1 ring-brand-cyan/20 dark:bg-brand-cyan/15 dark:text-zinc-50'
          : 'rounded-bl-md border border-zinc-200 bg-white text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-50'
      )}>
        {message.referral && (
          <p className="mb-1.5 inline-flex items-center gap-1.5 rounded-lg bg-brand-magenta/10 px-2 py-0.5 text-xs font-medium text-brand-magenta-deep dark:text-brand-magenta">
            <Megaphone className="h-3 w-3" /> {message.referral.headline ? `Desde el anuncio «${message.referral.headline}»` : 'Desde un anuncio de Meta'}
          </p>
        )}
        {authorLabel(message) && <p className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">{authorLabel(message)}</p>}
        <p className="whitespace-pre-wrap break-words">{bold ? withBold(message.text) : message.text}</p>
        <p className="mt-0.5 flex items-center justify-end gap-1.5 text-xs text-zinc-400" title={formatDateTime(message.occurredAt)}>
          {formatTime(message.occurredAt)}
          {mine && <DeliveryStatus status={message.status} />}
        </p>
      </div>
    </li>
  );
};

const BRIEF_ROWS = [
  ['serviceInterest', 'Servicio'], ['company', 'Marca o empresa'], ['sector', 'Sector'], ['city', 'Ciudad'],
  ['timeline', 'Para cuándo'], ['budget', 'Presupuesto']
];

/** Lo que Bria averiguó en la conversación, para que el equipo no tenga que leerla entera. En el chat a pantalla
 *  completa del celular empieza cerrado, para que los mensajes queden a la vista. */
const BriaBrief = ({ brief, collapsed = false }) => {
  const rows = BRIEF_ROWS.filter(([key]) => brief?.[key]);
  if (!rows.length && !brief?.summary) return null;
  return (
    <details open={!collapsed} className="group mb-3 rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-900/60" data-wa-brief>
      <summary className="brain-type-label flex cursor-pointer list-none items-center gap-1.5 [&::-webkit-details-marker]:hidden">
        <Sparkles className="h-3.5 w-3.5 text-brand-cyan-deep dark:text-brand-cyan" /> Lo que Bria averiguó
        <ChevronDown className="ml-auto h-4 w-4 text-zinc-400 transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="mt-1.5">
        {brief.summary && <p className="brain-type-body mb-2">{brief.summary}</p>}
        {rows.length > 0 && (
          <dl className="grid grid-cols-1 gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
            {rows.map(([key, label]) => (
              <div key={key} className="flex min-w-0 gap-1.5">
                <dt className="shrink-0 text-zinc-500 dark:text-zinc-400">{label}:</dt>
                <dd className="min-w-0 break-words text-zinc-900 dark:text-zinc-50">{brief[key]}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </details>
  );
};

/** Quién atiende: Bria o el equipo, con el botón para tomar la conversación o devolvérsela. */
const BriaStatus = ({ leadId, contact, available }) => {
  const toggle = useSetWhatsAppBria();
  if (!available || !contact || contact.authorizationPending) return null;
  const briaOn = !contact.botPausedAt;
  const change = active => toggle.mutate({ id: leadId, active }, {
    // Al devolverla, Bria responde lo pendiente; si con eso vuelve a pasarla al equipo, se dice, para que el botón
    // que sigue en «Devolver a Bria» no parezca que no hizo nada.
    onSuccess: result => {
      if (!active) return toast.success('Tomaste la conversación: Bria ya no responde.');
      if (result?.agent?.handoff) return toast.success('Bria respondió y te volvió a pasar la conversación.');
      return toast.success(result?.agent?.replied ? 'Bria respondió y sigue atendiendo.' : 'Bria vuelve a atender esta conversación.');
    },
    onError: failure => toast.error(failure.message)
  });
  return (
    <div className="mb-3 flex flex-col gap-2 rounded-xl border border-zinc-200 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between dark:border-zinc-800" data-wa-bria={briaOn ? 'on' : 'off'}>
      <p className="flex items-start gap-2 text-sm text-zinc-700 dark:text-zinc-300">
        <Sparkles className={cn('mt-0.5 h-4 w-4 shrink-0', briaOn ? 'text-brand-cyan-deep dark:text-brand-cyan' : 'text-zinc-400')} />
        <span>
          {briaOn ? 'Bria está atendiendo esta conversación.' : <><span className="font-semibold">La atiende el equipo.</span>{contact.botPausedReason ? ` ${contact.botPausedReason}` : ''}</>}
        </span>
      </p>
      <Button type="button" variant="outline" size="sm" className="w-full shrink-0 sm:w-auto" disabled={toggle.isPending} onClick={() => change(!briaOn)}>
        {toggle.isPending && <Loader2 className="h-4 w-4 animate-spin" />} {briaOn ? 'Tomar conversación' : 'Devolver a Bria'}
      </Button>
    </div>
  );
};

/** La ventana de 24 horas se vuelve a medir en el navegador cada 30 segundos: si se cierra con la ficha abierta, la caja
 *  de respuesta desaparece sin esperar la siguiente consulta (el servidor igual rechaza el envío). */
const useWindowOpen = contact => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!contact?.windowClosesAt) return undefined;
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, [contact?.windowClosesAt]);
  if (!contact?.canReply) return false;
  return !contact.windowClosesAt || new Date(contact.windowClosesAt).getTime() > now;
};

const CrmWhatsAppPanel = ({ leadId, origin }) => {
  const { data, isLoading, error } = useCrmWhatsApp(leadId);
  const send = useSendWhatsApp();
  const [text, setText] = useState('');
  // En el celular la conversación se abre a pantalla completa, como en WhatsApp: encabezado arriba, mensajes en
  // el medio y la caja de respuesta pegada abajo (28 de noviembre de 2026, Rodny: chatear desde el celular).
  const [expanded, setExpanded] = useState(false);
  const scrollRef = useRef(null);
  const messages = data?.messages || [];
  const contact = data?.contacts?.[0] || null;
  const canReply = useWindowOpen(contact);
  const channel = contact?.channelLabel || 'WhatsApp';
  const isWhatsApp = !contact || contact.channel === 'WHATSAPP' || !contact.channel;

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages.length, expanded]);

  // Con el teclado abierto, iOS y Android achican el viewport visual pero no `100dvh`: el chat sigue al viewport
  // visual para que la caja de respuesta quede encima del teclado (como TeamChat y BriaAssistant).
  const [viewport, setViewport] = useState(null);
  useEffect(() => {
    if (!expanded || !window.visualViewport) return undefined;
    const view = window.visualViewport;
    const update = () => setViewport({ height: view.height, top: view.offsetTop });
    update();
    view.addEventListener('resize', update);
    view.addEventListener('scroll', update);
    return () => { view.removeEventListener('resize', update); view.removeEventListener('scroll', update); setViewport(null); };
  }, [expanded]);

  useEffect(() => {
    if (!expanded || !scrollRef.current) return;
    scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [viewport?.height, expanded]);

  useEffect(() => {
    if (!expanded) return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = event => { if (event.key === 'Escape') setExpanded(false); };
    window.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = previous; window.removeEventListener('keydown', onKey); };
  }, [expanded]);

  // Solo aparece si hay conversación, o si la oportunidad vino por WhatsApp y todavía carga.
  if (!isLoading && !error && !contact && origin !== 'WHATSAPP') return null;

  const submit = event => {
    event.preventDefault();
    const value = text.trim();
    if (!value || !canReply) return;
    send.mutate({ id: leadId, text: value }, {
      onSuccess: () => { setText(''); toast.success(`Mensaje enviado por ${channel}.`); },
      onError: failure => toast.error(failure.message)
    });
  };

  const handle = contact?.username ? `@${contact.username}` : null;
  const who = contact ? [contact.profileName, contact.phone || handle].filter(Boolean).join(' · ') : '';

  const consent = contact && (contact.authorizationPending ? (
    <p className="mb-3 flex items-start gap-2 rounded-xl bg-status-attention/15 px-3 py-2 text-xs text-status-attention-fg" data-wa-consent="pending">
      <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" /> Aún no autoriza el tratamiento de sus datos. Bria se lo pidió en la bienvenida y no conversa con la persona hasta que acepte; si responde «No acepto», la conversación se borra.
    </p>
  ) : (
    <p className="mb-3 flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400" data-wa-consent="ok">
      <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-brand-cyan-deep dark:text-brand-cyan" /> Autorizó el tratamiento de sus datos el {formatDateTime(contact.dataAuthorizedAt)}
    </p>
  ));

  const list = messages.length === 0 ? (
    <p className="rounded-xl bg-zinc-50 px-4 py-6 text-center text-sm text-zinc-500 dark:bg-zinc-900 dark:text-zinc-400">Todavía no hay mensajes de {channel} con esta persona.</p>
  ) : (
    <ol
      ref={expanded ? undefined : scrollRef}
      className={cn('space-y-2 rounded-xl bg-zinc-50 p-3 dark:bg-zinc-900/60', !expanded && 'max-h-[60vh] overflow-y-auto overscroll-contain sm:max-h-[26rem]')}
      aria-label={`Mensajes de ${channel}`}
    >
      {messages.map(message => <Bubble key={message.id} message={message} bold={isWhatsApp} />)}
    </ol>
  );

  const composer = contact && (canReply ? (
    <div className={cn(expanded ? 'border-t border-zinc-200 bg-white px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] dark:border-zinc-800 dark:bg-zinc-950' : 'mt-3')}>
      <form onSubmit={submit} className="flex items-end gap-2">
        <label htmlFor={`wa-reply-${leadId}`} className="sr-only">Responder por {channel}</label>
        <textarea
          id={`wa-reply-${leadId}`}
          value={text}
          onChange={event => setText(event.target.value)}
          onKeyDown={event => { if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) submit(event); }}
          maxLength={data?.maxLength || 4096}
          rows={expanded ? 1 : 2}
          placeholder="Escribe la respuesta…"
          className="max-h-40 min-h-[2.75rem] w-full min-w-0 flex-1 resize-y rounded-xl border border-zinc-200 bg-white px-3 py-2 text-base text-zinc-900 outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20 sm:text-sm dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-50"
        />
        <Button type="submit" disabled={send.isPending || !text.trim()} aria-label="Enviar" className="h-11 w-11 shrink-0 gap-2 rounded-full p-0 sm:w-auto sm:rounded-xl sm:px-4">
          {send.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <SendMessage className="h-4 w-4" />} <span className="hidden sm:inline">Enviar</span>
        </Button>
      </form>
      {contact.windowClosesAt && (
        <p className="mt-1.5 text-xs text-zinc-500 dark:text-zinc-400">Puedes escribirle libre hasta el {formatDateTime(contact.windowClosesAt)}</p>
      )}
    </div>
  ) : (
    <p className={cn('flex items-start gap-2 bg-status-attention/15 px-3 py-2.5 text-sm text-status-attention-fg', expanded ? 'pb-[max(0.75rem,env(safe-area-inset-bottom))]' : 'mt-3 rounded-xl')} data-wa-window="closed">
      <Clock className="mt-0.5 h-4 w-4 shrink-0" />
      {isWhatsApp
        ? 'Pasaron más de 24 horas desde su último mensaje. WhatsApp solo deja escribirle con una plantilla aprobada; mientras tanto, llámala o escríbele por otro medio.'
        : `Pasaron más de 24 horas desde su último mensaje. ${channel} solo deja responder dentro de ese plazo: cuando vuelva a escribir se abre otra vez; mientras tanto, búscala por otro medio.`}
    </p>
  ));

  const body = (
    <>
      {consent}
      <BriaStatus leadId={leadId} contact={contact} available={Boolean(data?.briaAvailable)} />
      <BriaBrief brief={contact?.brief} collapsed={expanded} />
      {isLoading && <p className="flex items-center gap-2 py-6 text-sm text-zinc-500"><Loader2 className="h-4 w-4 animate-spin" /> Cargando la conversación…</p>}
      {error && <p className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">{error.message}</p>}
      {!isLoading && !error && list}
    </>
  );

  if (expanded) {
    // Va en un portal: la ficha entra con una animación que usa `transform`, y eso encerraría el `fixed` en la ficha.
    return createPortal(
      <section role="dialog" aria-modal="true" aria-label={`Conversación de ${channel}`} className="fixed inset-x-0 top-0 z-[80] flex h-[100dvh] flex-col bg-white dark:bg-zinc-950" data-crm-whatsapp data-wa-expanded
        style={viewport ? { height: `${viewport.height}px`, top: `${viewport.top}px` } : undefined}>
        <header className="flex items-center gap-2 border-b border-zinc-200 px-2 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 dark:border-zinc-800">
          <Button type="button" variant="ghost" size="icon" className="h-11 w-11 shrink-0" onClick={() => setExpanded(false)} aria-label="Volver a la oportunidad">
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-zinc-950 dark:text-zinc-50">{contact?.profileName || handle || `Conversación de ${channel}`}</p>
            {(contact?.phone || handle) && <p className="truncate text-xs text-zinc-500 dark:text-zinc-400">{contact.phone || `${channel} · ${handle}`}</p>}
          </div>
        </header>
        <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3">{body}</div>
        {!isLoading && !error && composer}
      </section>,
      document.body
    );
  }

  return (
    <section className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 dark:border-zinc-800 dark:bg-zinc-950" data-crm-whatsapp>
      <div className="mb-3 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-950 dark:text-zinc-50">
            <MessageCircle className="h-4 w-4 shrink-0 text-brand-cyan-deep dark:text-brand-cyan" /> Conversación de {channel}
          </h2>
          {who && <p className="mt-0.5 truncate text-xs text-zinc-500 dark:text-zinc-400">{who}</p>}
        </div>
        {contact && (
          <Button type="button" variant="outline" size="sm" className="shrink-0 gap-1.5 lg:hidden" onClick={() => setExpanded(true)} data-wa-open-full>
            <ExpandView className="h-4 w-4" /> Abrir chat
          </Button>
        )}
      </div>
      {body}
      {!isLoading && !error && composer}
    </section>
  );
};

export default CrmWhatsAppPanel;
