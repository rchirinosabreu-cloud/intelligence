import React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { Dialog, DialogOverlay, DialogPortal, dialogMotion } from '@/components/ui/dialog';
import { Download, ImageIcon, X } from '@/components/ui/icons';

export default function TaskMediaPreviewModal({ onClose, previewImage, onDownload }) {
    if (!previewImage) return null;

    return (
        <Dialog open={!!previewImage} onOpenChange={(open) => !open && onClose()}>
            <DialogPortal>
                {/* Full-screen Fixed Overlay with adaptive blur background */}
                <DialogOverlay
                    onClick={onClose}
                    className={`fixed inset-0 z-[110] bg-white/70 dark:bg-black/80 backdrop-blur-md`}
                />

                {/* Centered responsive container utilizing DialogPrimitive.Content */}
                <DialogPrimitive.Content
                    className={`fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-[111] flex flex-col w-[calc(100vw-2rem)] h-[calc(100dvh-2rem)] max-w-6xl p-0 border-none bg-transparent outline-none focus:outline-none ${dialogMotion}`}
                    onPointerDownOutside={onClose}
                    onEscapeKeyDown={onClose}
                >
                    <DialogPrimitive.Title className="sr-only">Vista previa de imagen</DialogPrimitive.Title>
                    <DialogPrimitive.Description className="sr-only">
                        Vista ampliada del archivo adjunto con opciones para descargarlo o cerrar el visor.
                    </DialogPrimitive.Description>
                    <div
                        className="w-full h-full flex flex-col"
                        onPointerDown={(e) => {
                            e.stopPropagation();
                        }}
                    >
                        {/* Toolbar */}
                        <div className="flex items-center justify-between mb-4 bg-white/80 dark:bg-zinc-900/50 backdrop-blur-md p-3 rounded-2xl border border-zinc-200 dark:border-white/10 shadow-2xl shrink-0">
                            <div className="flex items-center gap-3 pl-2">
                                <div className="p-2 bg-primary/20 rounded-xl">
                                    <ImageIcon className="w-4 h-4 text-primary" />
                                </div>
                                <div className="flex flex-col">
                                    <span className="text-sm font-bold text-zinc-900 dark:text-white text-left">Vista previa de imagen</span>
                                    <span className="text-xs text-zinc-500 dark:text-zinc-400 font-medium tracking-tighter text-left">Archivo de tarea</span>
                                </div>
                            </div>
                            <div className="flex items-center gap-2">
                                <button
                                    onPointerDown={(e) => {
                                        e.stopPropagation();
                                    }}
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        e.preventDefault();
                                        onDownload(previewImage.downloadUrl);
                                    }}
                                    className="flex items-center gap-2 px-4 py-2 bg-primary hover:bg-primary/90 rounded-xl text-white text-xs font-bold transition-all shadow-lg cursor-pointer"
                                >
                                    <Download className="w-3.5 h-3.5" />
                                    DESCARGAR ARCHIVO
                                </button>
                                <button
                                    onPointerDown={(e) => {
                                        e.stopPropagation();
                                    }}
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        e.preventDefault();
                                        onClose();
                                    }}
                                    className="p-2.5 bg-zinc-100 hover:bg-zinc-200 dark:bg-white/10 dark:hover:bg-white/20 rounded-xl text-zinc-700 dark:text-white transition-all border border-zinc-200 dark:border-white/10 cursor-pointer"
                                    title="Cerrar"
                                    aria-label="Cerrar vista previa"
                                >
                                    <X className="w-5 h-5" />
                                </button>
                            </div>
                        </div>

                        {/* Image Region Contained perfectly inside Viewport */}
                        <div className="flex-1 bg-zinc-100/30 dark:bg-zinc-900/40 rounded-2xl border border-zinc-200 dark:border-white/5 overflow-hidden shadow-2xl relative flex items-center justify-center min-h-0 min-w-0">
                            <img
                                src={previewImage.displayUrl}
                                alt="Preview"
                                className="max-w-full max-h-full w-auto h-auto object-contain rounded-xl shadow-xl"
                            />
                        </div>
                    </div>
                </DialogPrimitive.Content>
            </DialogPortal>
        </Dialog>
    );
}
