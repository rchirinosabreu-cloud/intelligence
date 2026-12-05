import React, { useEffect, useRef, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { ChevronLeft, ChevronRight, Download, Loader2 } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { acquirePrivateMedia, cachedPrivateMedia, forgetPrivateMedia, savePrivateMedia } from '@/lib/privateMediaCache';
import { clearMediaTicket, getMediaTicket, mediaStreamUrl } from '@/lib/mediaPlayback';

// La tarjeta y el visor comparten los mismos bytes (`privateMediaCache`): reabrir la pieza no vuelve
// a bajar el archivo. Una entrega nueva trae otra dirección (`?v=`), así que nunca se muestran bytes
// viejos; cerrar sesión los suelta.
//
// Un video `streamable` (pieza final de una parrilla) tiene tres caminos (Rodny, 21 de noviembre de 2026):
// 1. ya está guardado en el dispositivo: abre al instante, sin red;
// 2. no está: se reproduce POR PEDAZOS con un pase en la dirección. La tarjeta solo pide el primer cuadro;
//    el video se baja cuando la persona le da a reproducir, y en ese momento se guarda para la próxima vez;
// 3. si el pase o la reproducción por pedazos fallan, vuelve al camino de siempre: bajarlo entero con la sesión.
export default function FinalMediaPreview({ sourceUrl, name, isVideo, streamable = false, open, onOpenChange, triggerRef, onDownload, downloading, downloadError, bare = false, onStep, place }) {
  const [attempt, setAttempt] = useState(0);
  const [wholeFile, setWholeFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [decoded, setDecoded] = useState(null);
  const inlineVideo = useRef(null);
  const largeVideo = useRef(null);
  const position = useRef(0);
  const current = preview?.source === sourceUrl && preview.attempt === attempt ? preview : null;
  const url = current?.url;
  const error = current?.error || (decoded?.url === url && decoded?.error)
    || (!sourceUrl ? 'La vista previa no está disponible. Puedes descargar el archivo.' : null);
  const loading = !error && (!url || decoded?.url !== url);

  useEffect(() => {
    if (!sourceUrl) return undefined;
    let active = true;
    let release = null;
    position.current = 0;
    const cached = cachedPrivateMedia(sourceUrl);
    if (cached) setPreview({ source: sourceUrl, attempt, url: cached });
    const show = result => {
      if (!active) { result.release(); return; }
      release = result.release;
      setPreview({ source: sourceUrl, attempt, url: result.url });
    };
    const download = () => acquirePrivateMedia(sourceUrl).then(show).catch(failure => {
      if (!active) return;
      console.error('[Entregables] Falló la vista previa:', failure.status || failure.name);
      setPreview({ source: sourceUrl, attempt, error: 'No pudimos cargar la vista previa. Revisa tu conexión o tu acceso e inténtalo de nuevo.' });
    });
    if (!isVideo || !streamable || cached || wholeFile === sourceUrl) download();
    else {
      acquirePrivateMedia(sourceUrl, { onlyCached: true })
        .then(async saved => {
          if (saved) return show(saved);
          const ticket = await getMediaTicket();
          if (!active) return undefined;
          if (!ticket) return download();
          return setPreview({ source: sourceUrl, attempt, url: mediaStreamUrl(sourceUrl, ticket), streaming: true });
        })
        .catch(() => { if (active) download(); });
    }
    return () => {
      active = false;
      release?.();
    };
  }, [sourceUrl, attempt, isVideo, streamable, wholeFile]);

  useEffect(() => {
    if (open && inlineVideo.current) {
      position.current = inlineVideo.current.currentTime || 0;
      inlineVideo.current.pause();
    }
  }, [open]);

  const close = () => {
    if (largeVideo.current) {
      largeVideo.current.pause();
      const time = largeVideo.current.currentTime;
      if (inlineVideo.current && Number.isFinite(time) && Number.isFinite(inlineVideo.current.duration)) inlineVideo.current.currentTime = time;
    }
    onOpenChange(false);
  };
  const ready = () => setDecoded({ url });
  // Al reproducir un video que llega por pedazos, se guarda en el dispositivo para la próxima vez.
  const playing = () => { if (current?.streaming) savePrivateMedia(sourceUrl); };
  const failed = event => {
    if (current?.streaming) {
      console.error('[Entregables] La reproducción por pedazos falló; se baja el archivo completo:', event.currentTarget.error?.code || 'MEDIA_ERROR');
      clearMediaTicket();
      setWholeFile(sourceUrl);
      return;
    }
    console.error('[Entregables] No se pudo mostrar el archivo:', event.currentTarget.error?.code || 'MEDIA_ERROR');
    setDecoded({ url, error: isVideo
      ? 'El navegador no pudo reproducir este vídeo. Puedes reintentar o descargarlo para abrirlo en tu dispositivo.'
      : 'El navegador no pudo mostrar esta imagen. Puedes reintentar o descargarla.' });
  };
  const feedback = error ? <div role="alert" className="flex min-h-36 flex-col items-center justify-center gap-3 p-5 text-center text-sm text-destructive">
    <p>{error}</p><Button type="button" variant="outline" size="lg" onClick={() => { if (sourceUrl) forgetPrivateMedia(sourceUrl); setAttempt(value => value + 1); }} className="px-3">Reintentar vista previa</Button>
  </div> : loading ? <div role="status" className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-zinc-100 p-4 text-center text-sm text-zinc-600 dark:bg-zinc-950 dark:text-zinc-300">
    <Loader2 aria-hidden="true" className="h-5 w-5 animate-spin" />{isVideo ? 'Cargando vídeo…' : 'Cargando imagen…'}
  </div> : null;

  return <>
    <div className="relative flex h-full w-full items-center justify-center" aria-busy={loading}>
      {url && !error && (isVideo
        ? <video key={url} ref={inlineVideo} src={url} aria-label={name} className={`h-full w-full ${bare ? 'object-cover' : 'object-contain'}`} controls={!bare} controlsList="nodownload" playsInline preload="metadata" onLoadedMetadata={ready} onLoadedData={ready} onPlaying={playing} onError={failed} />
        : <img key={url} src={url} alt={name} draggable={false} className={`h-full w-full ${bare ? 'object-cover' : 'object-contain'}`} onLoad={ready} onError={failed} />)}
      {bare && error ? <span className="px-2 text-center text-xs text-zinc-400">Sin vista previa</span> : feedback}
    </div>
    {open && <Dialog open onOpenChange={value => { if (!value) close(); }}>
      <DialogContent data-final-media-viewer closeLabel="Cerrar vista previa" overlayClassName="z-[120]" className="z-[121] flex max-w-5xl flex-col overflow-hidden rounded-xl p-4"
        onDragStart={event => event.stopPropagation()}
        onKeyDown={event => { if (!onStep || event.target.closest?.('video')) return; if (event.key === 'ArrowLeft') onStep(-1); if (event.key === 'ArrowRight') onStep(1); }}
        onCloseAutoFocus={event => { event.preventDefault(); triggerRef.current?.focus(); }}>
        <DialogTitle className="pr-12 text-base leading-6 break-words">{name}</DialogTitle>
        <DialogDescription className="sr-only">Vista completa del archivo, conservando sus proporciones originales.</DialogDescription>
        <div className="relative flex min-h-36 min-w-0 items-center justify-center overflow-hidden rounded-lg bg-zinc-100 dark:bg-zinc-950" aria-busy={loading}>
          {url && !error && (isVideo
            ? <video key={url} ref={largeVideo} src={url} aria-label={name} className="h-auto max-h-[calc(100dvh-13rem)] w-auto max-w-full object-contain" controls controlsList="nodownload" playsInline preload="metadata" onLoadedData={ready} onPlaying={playing} onError={failed}
              onLoadedMetadata={event => { ready(); const video = event.currentTarget; if (Number.isFinite(position.current) && position.current > 0 && Number.isFinite(video.duration)) video.currentTime = Math.min(position.current, video.duration); }} />
            : <img key={url} src={url} alt={name} draggable={false} className="h-auto max-h-[calc(100dvh-13rem)] w-auto max-w-full object-contain" onLoad={ready} onError={failed} />)}
          {feedback}
          {/* Con varios archivos se pasa de uno a otro sin cerrar el visor (Rodny, 5 de diciembre de 2026). */}
          {onStep && <>
            <Button type="button" variant="outline" size="icon" onClick={() => onStep(-1)} aria-label="Ver el archivo anterior" className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full"><ChevronLeft className="h-4 w-4" /></Button>
            <Button type="button" variant="outline" size="icon" onClick={() => onStep(1)} aria-label="Ver el archivo siguiente" className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full"><ChevronRight className="h-4 w-4" /></Button>
            {place && <span className="absolute left-1/2 top-2 -translate-x-1/2 rounded-full bg-black/60 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-white">{place}</span>}
          </>}
        </div>
        {onDownload && <Button type="button" variant="outline" size="lg" onClick={onDownload} disabled={downloading} aria-label={`Descargar ${name} desde el visor`} className="gap-2 self-start px-3">
          {downloading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}Descargar
        </Button>}
        {downloadError && <p role="alert" className="text-sm text-destructive">{downloadError}</p>}
      </DialogContent>
    </Dialog>}
  </>;
}
