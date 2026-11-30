import React from 'react';
import { Download, Eye, FileText, ImageIcon } from '@/components/ui/icons';
import { getApiBaseUrl } from '@/lib/apiBaseUrl';
import { commentFileUrls } from '@/lib/taskCommentAttachments';

export const getFileVisualMeta = (file = {}) => {
    const name = file.name || 'Adjunto de chat';
    const type = file.mimeType || file.type || '';
    const ext = name.includes('.') ? name.split('.').pop().toUpperCase() : 'ARCHIVO';
    const isImage = type.startsWith('image/') || /\.(jpeg|jpg|gif|png|webp|svg)$/i.test(name);
    const isPdf = type === 'application/pdf' || /\.pdf$/i.test(name);

    return {
        isImage,
        icon: isPdf ? FileText : isImage ? ImageIcon : FileText,
        label: isPdf ? 'PDF - Documento' : isImage ? `${ext} - Imagen` : `${ext} - Archivo`
    };
};

export default function TaskCommentAttachment({ attachment, taskId, commentId, onPreview, onDownload }) {
    const visualMeta = getFileVisualMeta({ name: attachment.name, mimeType: attachment.mimeType });
    const FileIcon = visualMeta.icon;

    // The file is gone but the comment keeps its place in the conversation:
    // say so plainly instead of offering a preview that cannot load.
    if (attachment.purgeState === 'PURGED') {
        const purgedOn = attachment.purgedAt
            ? new Date(attachment.purgedAt).toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric' })
            : null;
        return (
            <div className="mt-2 flex items-center gap-3 p-3 bg-zinc-50 dark:bg-zinc-950 border border-dashed border-zinc-300 dark:border-zinc-700 rounded-xl max-w-md">
                <div className="w-10 h-10 rounded-lg flex items-center justify-center shrink-0 bg-zinc-200/60 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400">
                    <FileIcon size={18} />
                </div>
                <div className="min-w-0">
                    <p className="text-xs font-bold text-zinc-500 dark:text-zinc-400 line-through truncate" title={attachment.name || 'Adjunto'}>
                        {attachment.name || 'Adjunto'}
                    </p>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                        Archivo eliminado por limpieza automática{purgedOn ? ` el ${purgedOn}` : ''}
                    </p>
                </div>
            </div>
        );
    }

    const { previewUrl: fileUrl, downloadUrl } = commentFileUrls(getApiBaseUrl(), taskId, commentId, attachment);

    return (
        <div className="mt-2 flex flex-col items-stretch justify-between gap-3 p-3 bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl max-w-md shadow-sm sm:flex-row sm:items-center sm:gap-4">
            <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-lg flex items-center justify-center shrink-0 bg-primary/10 text-primary">
                    <FileIcon size={18} />
                </div>
                <div className="min-w-0">
                    <p className="text-xs font-bold text-zinc-800 dark:text-zinc-200 truncate" title={attachment.name || 'Adjunto de chat'}>
                        {attachment.name || 'Adjunto de chat'}
                    </p>
                    <p className="text-xs font-medium text-zinc-400 mt-0.5">
                        {visualMeta.label}
                    </p>
                </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
                {visualMeta.isImage && (
                    <button
                        type="button"
                        onClick={() => onPreview({ proxy: fileUrl, downloadUrl, commentId, name: attachment.name })}
                        className="p-2 bg-white hover:bg-zinc-100 dark:bg-zinc-900 dark:hover:bg-zinc-800 text-primary rounded-lg border border-zinc-200 dark:border-zinc-800 transition-colors"
                        title="Vista previa"
                    >
                        <Eye size={14} />
                        <span className="sr-only">Vista previa</span>
                    </button>
                )}
                <button
                    type="button"
                    onClick={() => onDownload(downloadUrl)}
                    className="p-2 bg-brand-cyan-soft hover:bg-brand-cyan/10 text-brand-cyan-deep dark:bg-brand-cyan/15 dark:hover:bg-brand-cyan/20 dark:text-brand-cyan rounded-lg shadow-sm transition-colors"
                    title="Descargar archivo"
                    aria-label="Descargar archivo"
                >
                    <Download size={14} />
                </button>
            </div>
        </div>
    );
}
