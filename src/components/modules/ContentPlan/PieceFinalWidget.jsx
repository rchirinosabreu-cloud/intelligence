import React, { useRef, useState } from 'react';
import { getApiBaseUrl } from '@/lib/apiBaseUrl';
import { driveAssetUrls } from '@/lib/finalAssetShape';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { FileText, Link2, Loader2, UploadCloud } from '@/components/ui/icons';
import { CoverField, FinalAssetGrid, MEDIA_TILE } from './PieceMedia';
import FinalMediaPreview from './FinalMediaPreview';
import PieceTrash from './PieceTrash';
import { WIDGET } from './PlanProgress';

/**
 * Pieza final y portada, una al lado de la otra (Rodny, 5 de diciembre de 2026).
 *
 * La pieza es una sola miniatura, aunque sean varios archivos (un carrusel se ve agrupado, con su
 * cuenta). No lleva botones encima: al tocarla se abre el visor, y ahí están todos los archivos con
 * ver completo, descargar, quitar y ordenar. Añadir archivos y el enlace de Drive son dos iconos.
 */
export default function PieceFinalWidget({
  item, finalAssets, isEditing, acceptsCover, onFinalAssetUpload, onFinalAssetDelete, onFinalAssetReorder,
  isFinalAssetUploading, isFinalAssetDeleting, onDriveLink, directUploadPercent, onCoverUpload, onCoverRemove, isCoverBusy
}) {
  const [open, setOpen] = useState(false);
  const fileInput = useRef(null);
  const total = finalAssets.length;
  const first = finalAssets[0] || null;
  const drive = first ? driveAssetUrls(first) : null;
  const mime = first?.mimeType || '';
  const isImage = !drive && mime.startsWith('image/');
  const isVideo = !drive && mime.startsWith('video/');
  const sourceUrl = first && !drive ? `${getApiBaseUrl()}/api/content/items/${item.id}/final-assets/${first.id}?v=${encodeURIComponent(first.storageKey || '')}` : null;
  const pickFiles = () => fileInput.current?.click();
  const label = total > 1 ? `Ver la pieza final, ${total} archivos` : 'Ver la pieza final';

  return (
    <section aria-label="Entrega final" data-piece-final className={`${WIDGET} flex flex-col gap-3 xl:flex-1`}>
      <div className="flex flex-wrap items-start gap-5">
        <div className="flex min-w-0 flex-col gap-2">
          <h4 className="flex h-5 items-center text-sm font-semibold text-zinc-900 dark:text-white">Pieza final</h4>
          {first ? (
            <div className={`${MEDIA_TILE} ${total > 1 ? 'mr-2' : ''}`} data-final-stack={total}>
              {total > 2 && <span aria-hidden="true" className="absolute inset-0 translate-x-2 scale-y-90 rounded-xl border border-zinc-200 bg-zinc-100 dark:border-white/10 dark:bg-zinc-800" />}
              {total > 1 && <span aria-hidden="true" className="absolute inset-0 translate-x-1 scale-y-95 rounded-xl border border-zinc-200 bg-zinc-50 dark:border-white/10 dark:bg-zinc-900" />}
              <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-xl border border-zinc-200 bg-zinc-100 dark:border-white/10 dark:bg-zinc-950">
                {drive ? <iframe src={drive.embedUrl} title="" tabIndex={-1} aria-hidden="true" loading="lazy" className="h-full w-full border-0 bg-black" />
                  : (isImage || isVideo) ? <FinalMediaPreview bare sourceUrl={sourceUrl} name={first.name || 'Pieza final'} isVideo={isVideo} streamable open={false} onOpenChange={() => {}} />
                    : <span className="flex h-full w-full items-center justify-center"><FileText className="h-7 w-7 text-zinc-300" /></span>}
              </div>
              <button type="button" onClick={() => setOpen(true)} aria-label={label} title={label}
                className="absolute inset-0 rounded-xl outline-none ring-brand-cyan transition hover:ring-2 focus-visible:ring-2" />
              {total > 1 && <span className="pointer-events-none absolute bottom-1.5 right-1.5 flex h-6 min-w-6 items-center justify-center rounded-lg bg-black/60 px-1.5 text-xs font-bold tabular-nums text-white">{total}</span>}
            </div>
          ) : isEditing ? (
            <button type="button" onClick={pickFiles} disabled={isFinalAssetUploading} aria-label="Añadir archivos" title="Añadir archivos"
              className={`${MEDIA_TILE} flex items-center justify-center border border-dashed border-zinc-300 text-zinc-400 outline-none transition hover:border-brand-cyan hover:text-brand-cyan-deep focus-visible:ring-2 focus-visible:ring-brand-cyan dark:border-white/15`}>
              {isFinalAssetUploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <UploadCloud className="h-5 w-5" />}
            </button>
          ) : (
            <span className={`${MEDIA_TILE} flex items-center justify-center border border-dashed border-zinc-200 px-2 text-center text-xs text-zinc-400 dark:border-white/10`}>Sin pieza final</span>
          )}
        </div>

        {/* La portada se prepara en cualquier orden y sigue siendo opcional al programar. */}
        {acceptsCover && <CoverField item={item} isEditing={isEditing} onUpload={onCoverUpload} onRemove={onCoverRemove} isBusy={isCoverBusy} />}

        <div className="ml-auto flex gap-2 pt-7">
          <PieceTrash itemId={item.id} count={item.retiredFiles || 0} iconOnly />
          {isEditing && <>
            <Button type="button" variant="outline" size="icon" onClick={pickFiles} disabled={isFinalAssetUploading} aria-label="Añadir archivos" title="Añadir archivos">
              {isFinalAssetUploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <UploadCloud className="h-4 w-4" />}
            </Button>
            <Button type="button" variant="outline" size="icon" onClick={() => onDriveLink(item.id)} aria-label="Enlace de Drive" title="Enlace de Drive, para un video que pesa demasiado para subirlo">
              <Link2 className="h-4 w-4" />
            </Button>
          </>}
        </div>
      </div>

      <input ref={fileInput} type="file" multiple accept="image/*,video/*" className="hidden" disabled={isFinalAssetUploading}
        onChange={(event) => {
          const files = Array.from(event.target.files || []);
          if (files.length) onFinalAssetUpload(item.id, files);
          event.target.value = '';
        }} />

      {directUploadPercent !== null && (
        <div className="space-y-1.5" role="status" aria-live="polite">
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-white/10">
            <div className="h-full rounded-full bg-brand-cyan transition-all" style={{ width: `${directUploadPercent}%` }} />
          </div>
          <p className="text-xs font-bold text-zinc-500 dark:text-zinc-400">Subiendo al almacenamiento… {directUploadPercent}%</p>
        </div>
      )}

      {open && total > 0 && (
        <Dialog open onOpenChange={setOpen}>
          <DialogContent data-piece-final-viewer closeLabel="Cerrar la pieza final" className="flex max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] flex-col gap-4 overflow-y-auto rounded-2xl p-5 sm:max-w-3xl">
            <DialogTitle className="pr-10 text-base">Pieza final</DialogTitle>
            <DialogDescription className="text-xs text-zinc-500 dark:text-zinc-400">
              {total === 1 ? '1 archivo.' : `${total} archivos, en el orden en que salen en redes.`}
              {isEditing && total > 1 ? ' Arrastra una miniatura para cambiar el orden.' : ''}
            </DialogDescription>
            <FinalAssetGrid item={item} finalAssets={finalAssets} isEditing={isEditing} onDelete={onFinalAssetDelete} isDeleting={isFinalAssetDeleting}
              onReorder={onFinalAssetReorder} className={total === 1 ? 'mx-auto grid w-full max-w-sm grid-cols-1' : 'grid grid-cols-2 gap-3 sm:grid-cols-3'} />
          </DialogContent>
        </Dialog>
      )}
    </section>
  );
}
