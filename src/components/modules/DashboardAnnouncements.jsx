import Select from '@/components/ui/Select';
import FestiveDecor from '@/components/festive/FestiveDecor';
import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, Edit2, FileText, History, Loader2, Megaphone, Paperclip, Plus, Send, Trash2, X } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import DateDivider from '@/components/ui/DateDivider';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import RichCommentContent from '@/components/ui/RichCommentContent';
import RichTextEditor from '@/components/ui/RichTextEditor';
import SlideOver from '@/components/ui/SlideOver';
import TeamAvatar from '@/components/ui/TeamAvatar';
import { APPROVED_EMOJIS } from '@/constants/approvedEmojis';
import { cn } from '@/lib/utils';
import { announcementsInWeek, getAnnouncementWeek } from '@/lib/announcementWeek';
import { openAnnouncementPreview } from '@/lib/announcementApi';
import AnnouncementResponses from '@/components/notifications/AnnouncementResponses';
import AnnouncementFiles from '@/components/notifications/AnnouncementFiles';
import {
  ANNOUNCEMENT_FILE_LIMIT,
  announcementFileLabel,
  announcementFileProblem,
  announcementFileSrc,
  isAnnouncementImage,
  uploadAnnouncementFile
} from '@/lib/announcementFiles';

const formatAnnouncementDate = (value) => {
  if (!value) return '';
  return new Date(value).toLocaleDateString('es-CO', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });
};

const groupAnnouncementsByDate = (announcements) => announcements.reduce((groups, announcement) => {
  const dateKey = new Date(announcement.createdAt).toISOString().split('T')[0];
  const latestGroup = groups[groups.length - 1];

  if (!latestGroup || latestGroup.dateKey !== dateKey) {
    groups.push({ dateKey, date: announcement.createdAt, announcements: [announcement] });
  } else {
    latestGroup.announcements.push(announcement);
  }

  return groups;
}, []);

const AnnouncementCard = ({ announcement, compact = false, showDate = true, canManage = false, onEdit, onDelete, onResponses, isSubmitting = false }) => {
  const isPersonal = announcement.scope === 'MEMBER';

  // General announcements are for the whole team: soft cyan surface with a full border and larger text. Personal ones stay neutral.
  return (
    <article
      className={cn(
        'rounded-xl border p-4',
        isPersonal
          ? 'border-zinc-200/80 bg-white/70 dark:border-white/10 dark:bg-zinc-950/40'
          : 'border-brand-cyan/30 bg-brand-cyan/[0.07] dark:border-brand-cyan/30 dark:bg-brand-cyan/10',
        compact && 'p-3.5'
      )}
    >
      <div className="flex items-center justify-between gap-3 mb-2.5">
        {isPersonal ? (
          <div className="flex items-center gap-2 min-w-0">
            <TeamAvatar
              member={announcement.author || { name: 'Equipo Brainstudio' }}
              size={28}
              className="w-7 h-7 ring-2 ring-white dark:ring-zinc-900"
            />
            <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
              {announcement.author?.name || 'Equipo Brainstudio'}
            </span>
          </div>
        ) : (
          <span className="text-xs font-medium text-brand-cyan-deep dark:text-brand-cyan">
            Anuncio general
          </span>
        )}
        <div className="flex items-center gap-1.5">
          {showDate && (
            <time className="text-xs text-zinc-400 dark:text-zinc-500">
              {formatAnnouncementDate(announcement.createdAt)}
            </time>
          )}
          {!compact && canManage && !announcement.archivedAt && (
            <>
              <button
                type="button"
                onClick={() => onEdit?.(announcement)}
                disabled={isSubmitting}
                className="w-8 h-8 rounded-lg flex items-center justify-center transition-colors text-zinc-400 hover:bg-zinc-200 dark:hover:bg-zinc-800 hover:text-primary"
                title="Editar anuncio"
                aria-label="Editar anuncio"
              >
                <Edit2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onDelete?.(announcement)}
                disabled={isSubmitting}
                className={cn(
                  'w-8 h-8 rounded-lg flex items-center justify-center transition-colors',
                  'brain-danger-button-icon'
                )}
                title={isPersonal ? 'Eliminar anuncio' : 'Archivar anuncio'}
                aria-label={isPersonal ? 'Eliminar anuncio' : 'Archivar anuncio'}
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </>
          )}
        </div>
      </div>
      {/* Never clip an announcement: the whole text shows and the panel scrolls when there are several (Rodny, 19 September 2026). */}
      <div className={cn(
        !isPersonal ? '[&>div]:!text-base [&>div]:!leading-7 [&_*]:!text-zinc-900 dark:[&_*]:!text-zinc-50' : '[&>div]:!text-sm [&>div]:!leading-6 [&_*]:!text-zinc-800 dark:[&_*]:!text-zinc-100',
        '[&_mark]:!bg-brand-yellow/50 dark:[&_mark]:!bg-brand-yellow/30 break-words [&_*]:!whitespace-pre-wrap'
      )}>
        <RichCommentContent content={announcement.content} />
      </div>
      <AnnouncementFiles files={announcement.attachments} compact={compact} />
      {!isPersonal && <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
        <span className="text-zinc-500">{announcement.archivedAt ? 'Archivado' : announcement.openedAt ? (announcement.openedRevision === announcement.revision ? 'Abriste este anuncio' : 'Abriste una versión anterior') : announcement.dismissedAt ? 'Aviso cerrado sin abrir' : 'Sin apertura registrada'}</span>
        <button type="button" onClick={() => openAnnouncementPreview(announcement.id)} className="min-h-11 font-semibold text-primary">Ver anuncio</button>
        {canManage && <button type="button" onClick={() => onResponses?.(announcement.id)} className="min-h-11 font-semibold text-primary">Ver respuestas</button>}
      </div>}
    </article>
  );
};

const DashboardAnnouncements = ({
  announcements = [],
  teamMembers = [],
  canManage = false,
  onCreate,
  onUpdate,
  onDelete,
  isSubmitting = false,
  error,
  className
}) => {
  const editorRef = useRef(null);
  const [isOpen, setIsOpen] = useState(false);
  const [isComposerOpen, setIsComposerOpen] = useState(false);
  const [scope, setScope] = useState('GLOBAL');
  const [targetUserId, setTargetUserId] = useState('');
  const [content, setContent] = useState('');
  const [plainText, setPlainText] = useState('');
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [editingAnnouncement, setEditingAnnouncement] = useState(null);
  const [deleteCandidate, setDeleteCandidate] = useState(null);
  const [responsesId, setResponsesId] = useState(null);
  // Los archivos del anuncio que se escribe: se suben al elegirlos y se publican con el anuncio.
  const [attachments, setAttachments] = useState([]);
  const [attachmentNotice, setAttachmentNotice] = useState('');
  const fileInputRef = useRef(null);
  const localUrls = useRef(new Set());
  const requestId = useRef(crypto.randomUUID());
  const [announcementWeek, setAnnouncementWeek] = useState(() => getAnnouncementWeek());

  useEffect(() => {
    let timer;
    const refreshWeek = () => {
      const next = getAnnouncementWeek();
      setAnnouncementWeek(current => current.start === next.start ? current : next);
      window.clearTimeout(timer);
      timer = window.setTimeout(refreshWeek, Math.max(1, next.end - Date.now() + 1));
    };
    refreshWeek();
    // A sleeping/background tab also resets as soon as the person returns.
    window.addEventListener('focus', refreshWeek);
    document.addEventListener('visibilitychange', refreshWeek);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', refreshWeek);
      document.removeEventListener('visibilitychange', refreshWeek);
    };
  }, []);

  const activeMembers = teamMembers.filter((member) => member.userId && member.isActive !== false);
  const readyAttachments = attachments.filter(attachment => attachment.status === 'ready');
  const isUploading = attachments.some(attachment => attachment.status === 'uploading');
  const failedAttachment = attachments.find(attachment => attachment.status === 'error');
  const hasBody = Boolean(plainText.trim()) || readyAttachments.length > 0;
  const canPublish = hasBody && !isUploading && (editingAnnouncement || scope === 'GLOBAL' || targetUserId);
  const announcementGroups = groupAnnouncementsByDate(announcements);
  const weeklyAnnouncements = announcementsInWeek(announcements.filter(row => !row.archivedAt), announcementWeek);

  const forgetLocalUrls = () => {
    localUrls.current.forEach(url => URL.revokeObjectURL(url));
    localUrls.current.clear();
  };
  useEffect(() => forgetLocalUrls, []);

  const resetComposer = () => {
    requestId.current = crypto.randomUUID();
    forgetLocalUrls();
    setAttachments([]);
    setAttachmentNotice('');
    setContent('');
    setPlainText('');
    setTargetUserId('');
    setShowEmojiPicker(false);
    setEditingAnnouncement(null);
    editorRef.current?.clear();
  };

  const startCreating = () => {
    resetComposer();
    setScope('GLOBAL');
    setIsComposerOpen(true);
  };

  const startEditing = (announcement) => {
    if (!canManage) return;
    setEditingAnnouncement(announcement);
    setScope(announcement.scope);
    setContent(announcement.content);
    setPlainText(announcement.content.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/gi, ' ').trim());
    forgetLocalUrls();
    setAttachments((announcement.attachments || []).filter(file => !file.removed && file.url).map(file => ({
      key: file.id, id: file.id, name: file.name, mimeType: file.mimeType, size: file.size, src: announcementFileSrc(file.url), status: 'ready'
    })));
    setAttachmentNotice('');
    setShowEmojiPicker(false);
    setIsComposerOpen(true);
  };

  const openHistory = (compose = false) => {
    setIsOpen(true);
    if (compose && canManage) startCreating();
  };

  const addAttachments = async (fileList) => {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    const room = ANNOUNCEMENT_FILE_LIMIT - attachments.filter(attachment => attachment.status !== 'error').length;
    const problems = [];
    if (files.length > room) problems.push(`Un anuncio lleva hasta ${ANNOUNCEMENT_FILE_LIMIT} archivos.`);
    const accepted = [];
    for (const file of files.slice(0, Math.max(0, room))) {
      const problem = announcementFileProblem(file);
      if (problem) problems.push(problem);
      else accepted.push(file);
    }
    setAttachmentNotice(problems.join(' '));
    const pending = accepted.map(file => {
      // Solo las imágenes llevan miniatura local; los documentos se ven con su icono.
      const src = isAnnouncementImage(file) ? URL.createObjectURL(file) : null;
      if (src) localUrls.current.add(src);
      return { key: crypto.randomUUID(), name: file.name, mimeType: file.type, size: file.size, src, status: 'uploading', file };
    });
    setAttachments(current => [...current, ...pending.map(({ file, ...attachment }) => attachment)]);
    await Promise.all(pending.map(async ({ key, file }) => {
      try {
        const uploaded = await uploadAnnouncementFile(file);
        setAttachments(current => current.map(attachment => attachment.key === key ? { ...attachment, id: uploaded.id, mimeType: uploaded.mimeType || attachment.mimeType, status: 'ready' } : attachment));
      } catch (uploadError) {
        setAttachments(current => current.map(attachment => attachment.key === key ? { ...attachment, status: 'error', error: uploadError.message } : attachment));
      }
    }));
  };

  const removeAttachment = (key) => {
    setAttachments(current => {
      const attachment = current.find(row => row.key === key);
      if (attachment?.src && localUrls.current.has(attachment.src)) {
        URL.revokeObjectURL(attachment.src);
        localUrls.current.delete(attachment.src);
      }
      return current.filter(row => row.key !== key);
    });
  };

  const handleSubmit = async () => {
    if (!canManage || !canPublish || isSubmitting) return;

    try {
      if (editingAnnouncement) {
        if (!canManage || !onUpdate) return;
        await onUpdate({
          id: editingAnnouncement.id,
          scope: editingAnnouncement.scope,
          expectedRevision: editingAnnouncement.revision,
          content,
          fileIds: readyAttachments.map(attachment => attachment.id)
        });
      } else {
        if (!onCreate) return;
        await onCreate({
          scope,
          requestId: requestId.current,
          targetUserId: scope === 'MEMBER' ? targetUserId : undefined,
          content,
          fileIds: readyAttachments.map(attachment => attachment.id)
        });
      }
      resetComposer();
      setIsComposerOpen(false);
    } catch (submissionError) {
      console.error('[DashboardAnnouncements] Error saving announcement:', submissionError);
    }
  };

  const requestDelete = (announcement) => {
    if (!canManage || isSubmitting) return;
    setDeleteCandidate(announcement);
  };

  const confirmDelete = async () => {
    if (!canManage || !onDelete || !deleteCandidate || isSubmitting) return;

    try {
      await onDelete({ id: deleteCandidate.id, scope: deleteCandidate.scope, expectedRevision: deleteCandidate.revision });
      if (editingAnnouncement?.id === deleteCandidate.id) {
        resetComposer();
        setIsComposerOpen(false);
      }
      setDeleteCandidate(null);
    } catch (deletionError) {
      console.error('[DashboardAnnouncements] Error deleting announcement:', deletionError);
    }
  };

  return (
    <>
      <section className={cn('brain-glass', className, 'relative p-0 flex flex-col min-h-[360px]')} aria-labelledby="dashboard-announcements-title">
        <FestiveDecor kind="guirnalda" position="arriba" />
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-zinc-200/70 dark:border-white/10">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-brand-cyan/10 dark:bg-brand-cyan/15 flex items-center justify-center shrink-0">
              <Megaphone className="w-[18px] h-[18px] text-brand-cyan-deep dark:text-brand-cyan" />
            </span>
            <div className="min-w-0">
              <h3 id="dashboard-announcements-title" className="text-base font-semibold text-zinc-950 dark:text-white">Anuncios</h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">Información importante de esta semana</p>
            </div>
          </div>
          {canManage && (
            <button
              type="button"
              onClick={() => openHistory(true)}
              className="w-9 h-9 rounded-lg border border-zinc-200 dark:border-zinc-800 text-zinc-500 dark:text-zinc-300 hover:text-primary hover:border-primary/30 flex items-center justify-center transition-colors"
              title="Crear anuncio"
              aria-label="Crear anuncio"
            >
              <Plus className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto min-h-0 p-4 space-y-3 custom-scrollbar">
          {weeklyAnnouncements.length > 0 ? (
            weeklyAnnouncements.slice(0, 3).map((announcement) => (
              <AnnouncementCard key={`${announcement.scope}-${announcement.id}`} announcement={announcement} compact />
            ))
          ) : (
            <div className="h-full min-h-[190px] flex flex-col items-center justify-center text-center px-6">
              <Megaphone className="w-8 h-8 text-zinc-300 dark:text-zinc-700 mb-3" />
              <p className="text-sm font-semibold text-zinc-700 dark:text-zinc-200">Sin anuncios esta semana</p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">Los avisos generales y personales de esta semana aparecerán aquí.</p>
            </div>
          )}
        </div>

        <div className="px-4 py-3 border-t border-zinc-200/70 dark:border-white/10">
          <Button variant="ghost" size="sm" className="w-full gap-2 rounded-lg" onClick={() => openHistory(false)}>
            <History className="w-4 h-4" />
            Ver historial de anuncios
          </Button>
        </div>
      </section>

      <SlideOver
        open={isOpen}
        onOpenChange={setIsOpen}
        title="Anuncios"
        description="Historial general y mensajes dirigidos exclusivamente a ti"
        icon={<Megaphone className="w-5 h-5 text-primary" />}
        iconBgColor="bg-primary/10 dark:bg-primary/15"
      >
        {canManage && (
          <div className="shrink-0 border-b border-zinc-200 dark:border-zinc-800">
            <div className="p-4 flex justify-end">
              <Button
                variant={isComposerOpen ? 'secondary' : 'default'}
                className="gap-2 rounded-lg"
                onClick={() => {
                  if (isComposerOpen) {
                    resetComposer();
                    setIsComposerOpen(false);
                  } else {
                    startCreating();
                  }
                }}
              >
                {isComposerOpen ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                {isComposerOpen ? 'Cerrar editor' : 'Nuevo anuncio'}
              </Button>
            </div>

            {isComposerOpen && (
              <div className="px-4 pb-5 space-y-4">
                {editingAnnouncement ? (
                  <div className="flex items-center gap-3 rounded-lg border border-primary/20 bg-primary/5 dark:bg-primary/10 px-4 py-3">
                    <Edit2 className="w-4 h-4 text-primary shrink-0" />
                    <div>
                      <p className="text-sm font-semibold text-zinc-900 dark:text-white">Editar anuncio</p>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">
                        {editingAnnouncement.scope === 'GLOBAL' ? 'Anuncio general' : 'Anuncio personal'}
                      </p>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="inline-flex w-full rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 p-1">
                      {[
                        { value: 'GLOBAL', label: 'Anuncio general' },
                        { value: 'MEMBER', label: 'Una persona' }
                      ].map((option) => (
                        <button
                          key={option.value}
                          type="button"
                          onClick={() => setScope(option.value)}
                          className={cn(
                            'flex-1 min-h-9 rounded-md px-3 text-sm font-semibold transition-colors',
                            scope === option.value
                              ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-sm'
                              : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
                          )}
                        >
                          {option.label}
                        </button>
                      ))}
                    </div>

                    {scope === 'MEMBER' && (
                      <label className="block">
                        <span className="block text-xs font-semibold text-zinc-600 dark:text-zinc-300 mb-2">Destinatario</span>
                        <Select
                          value={targetUserId}
                          onChange={(event) => setTargetUserId(event.target.value)}
                          className="w-full rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-4 py-3 text-sm font-semibold text-zinc-800 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-primary/30"
                        >
                          <option value="">Seleccionar persona</option>
                          {activeMembers.map((member) => (
                            <option key={member.userId} value={member.userId}>{member.name} - {member.role}</option>
                          ))}
                        </Select>
                      </label>
                    )}
                  </>
                )}

                <div className="relative">
                  <RichTextEditor
                    ref={editorRef}
                    value={content}
                    onChange={setContent}
                    onTextChange={setPlainText}
                    onSend={handleSubmit}
                    placeholder={editingAnnouncement ? 'Actualiza el contenido del anuncio...' : scope === 'GLOBAL' ? 'Escribe un anuncio para todo el equipo...' : 'Escribe un anuncio personal...'}
                    teamMembers={activeMembers}
                    attachmentAction={(
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={attachments.length >= ANNOUNCEMENT_FILE_LIMIT}
                        className="w-9 h-9 flex items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-200 hover:text-primary dark:hover:bg-zinc-800 transition-colors disabled:opacity-40 disabled:hover:bg-transparent"
                        title="Adjuntar imágenes o archivos"
                        aria-label="Adjuntar imágenes o archivos al anuncio"
                      >
                        <Paperclip className="w-[18px] h-[18px]" />
                      </button>
                    )}
                    emojiAction={(
                      <button
                        type="button"
                        onClick={() => setShowEmojiPicker((current) => !current)}
                        className="w-9 h-9 flex items-center justify-center rounded-lg text-lg text-zinc-500 hover:bg-zinc-200 dark:hover:bg-zinc-800 transition-colors"
                        title="Insertar emoji"
                        aria-label="Insertar emoji"
                      >
                        😀
                      </button>
                    )}
                    sendAction={(
                      <button
                        type="button"
                        onClick={handleSubmit}
                        disabled={!canPublish || isSubmitting}
                        className={cn(
                          'w-9 h-9 flex items-center justify-center rounded-lg transition-colors',
                          canPublish && !isSubmitting ? 'bg-primary text-white' : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-400'
                        )}
                        title={editingAnnouncement ? 'Guardar cambios' : 'Publicar anuncio'}
                        aria-label={editingAnnouncement ? 'Guardar cambios' : 'Publicar anuncio'}
                      >
                        {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                      </button>
                    )}
                  />

                  {showEmojiPicker && (
                    <div data-side-panel-ignore="true" className="brain-popover-surface absolute right-2 bottom-12 z-30 w-[280px] p-2">
                      <div className="grid grid-cols-7 gap-1 max-h-44 overflow-y-auto">
                        {APPROVED_EMOJIS.map((emoji) => (
                          <button
                            key={emoji}
                            type="button"
                            onClick={() => {
                              editorRef.current?.insertEmoji(emoji);
                              setShowEmojiPicker(false);
                            }}
                            className="w-9 h-9 flex items-center justify-center rounded-lg text-xl hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                          >
                            {emoji}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  className="sr-only"
                  tabIndex={-1}
                  aria-hidden="true"
                  onChange={(event) => {
                    addAttachments(event.target.files);
                    event.target.value = '';
                  }}
                />

                {attachments.length > 0 && (
                  <div className="space-y-2">
                    <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4" aria-label="Archivos del anuncio">
                      {attachments.map((attachment) => (
                        <li key={attachment.key} className="relative aspect-square overflow-hidden rounded-lg border border-zinc-200 bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900">
                          {attachment.src ? (
                            <img src={attachment.src} alt={attachment.name} className={cn('h-full w-full object-cover', attachment.status !== 'ready' && 'opacity-50')} />
                          ) : (
                            <div className={cn('flex h-full w-full flex-col items-center justify-center gap-1.5 px-2 pt-3 text-center', attachment.status !== 'ready' && 'opacity-50')}>
                              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-cyan/10 text-brand-cyan-deep dark:bg-brand-cyan/15 dark:text-brand-cyan">
                                <FileText className="h-[18px] w-[18px]" />
                              </span>
                              <span className="line-clamp-2 w-full break-words [overflow-wrap:anywhere] text-xs font-semibold leading-tight text-zinc-800 dark:text-zinc-100">{attachment.name}</span>
                              <span className="text-xs text-zinc-500 dark:text-zinc-400">{announcementFileLabel(attachment)}</span>
                            </div>
                          )}
                          {attachment.status === 'uploading' && (
                            <span className="absolute inset-0 flex items-center justify-center bg-white/40 dark:bg-black/40" role="status" aria-label={`Subiendo ${attachment.name}`}>
                              <Loader2 className="w-5 h-5 animate-spin text-primary" />
                            </span>
                          )}
                          {attachment.status === 'error' && (
                            <span className="absolute inset-x-0 bottom-0 flex items-center gap-1 bg-destructive/90 px-1.5 py-1 text-xs font-semibold leading-tight text-white" title={attachment.error}>
                              <AlertCircle className="w-3 h-3 shrink-0" /> No se subió
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => removeAttachment(attachment.key)}
                            className="absolute right-1 top-1 flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-white transition-colors hover:bg-black/80"
                            aria-label={`Quitar ${attachment.name}`}
                            title="Quitar archivo"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </li>
                      ))}
                    </ul>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      Hasta {ANNOUNCEMENT_FILE_LIMIT} imágenes o archivos de 25 MB. Se guardan 30 días y luego se borran solos.
                    </p>
                  </div>
                )}
                {failedAttachment && (
                  <p className="text-xs font-semibold text-destructive">{failedAttachment.error} Quítalo o vuelve a añadirlo.</p>
                )}
                {attachmentNotice && <p className="text-xs font-semibold text-destructive">{attachmentNotice}</p>}

                {error && <p className="text-xs font-semibold text-destructive">{error.message}</p>}
              </div>
            )}
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-4 pb-4 custom-scrollbar">
          {announcements.length > 0 ? (
            announcementGroups.map((group) => (
              <div key={group.dateKey}>
                <DateDivider date={group.date} />
                <div className="space-y-3">
                  {group.announcements.map((announcement) => (
                    <AnnouncementCard
                      key={`${announcement.scope}-${announcement.id}`}
                      announcement={announcement}
                      showDate={false}
                      canManage={canManage}
                      onEdit={startEditing}
                      onDelete={requestDelete}
                      onResponses={setResponsesId}
                      isSubmitting={isSubmitting}
                    />
                  ))}
                </div>
              </div>
            ))
          ) : (
            <div className="h-full flex items-center justify-center text-sm text-zinc-500 dark:text-zinc-400">No hay anuncios en el historial.</div>
          )}
        </div>
      </SlideOver>

      <Dialog
        open={Boolean(deleteCandidate)}
        onOpenChange={(open) => {
          if (!open && !isSubmitting) setDeleteCandidate(null);
        }}
      >
        <DialogContent
          overlayClassName="z-[120]"
          className="z-[121] max-w-md rounded-lg border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950"
        >
          <DialogHeader>
            <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-lg bg-destructive/10 text-destructive">
              <Trash2 className="w-5 h-5" />
            </div>
            <DialogTitle className="text-zinc-950 dark:text-white">{deleteCandidate?.scope === 'GLOBAL' ? 'Archivar anuncio' : 'Eliminar anuncio'}</DialogTitle>
            <DialogDescription className="text-zinc-500 dark:text-zinc-400 leading-6">
              {deleteCandidate?.scope === 'GLOBAL' ? 'Dejará de aparecer en el tablero y se retirarán sus avisos pendientes. El contenido y las respuestas se conservan en el historial.' : 'Este anuncio personal dejará de aparecer en el dashboard y en su historial. Esta acción no se puede deshacer.'}
            </DialogDescription>
          </DialogHeader>
          {error && <p className="text-xs font-semibold text-destructive">{error.message}</p>}
          <DialogFooter className="gap-2 sm:space-x-0">
            <Button variant="outline" className="rounded-lg" disabled={isSubmitting} onClick={() => setDeleteCandidate(null)}>
              Cancelar
            </Button>
            <Button variant="destructive" className="rounded-lg gap-2" disabled={isSubmitting} onClick={confirmDelete}>
              {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
              {deleteCandidate?.scope === 'GLOBAL' ? 'Archivar anuncio' : 'Eliminar anuncio'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <AnnouncementResponses id={responsesId} onClose={() => setResponsesId(null)} />
    </>
  );
};

export default DashboardAnnouncements;
