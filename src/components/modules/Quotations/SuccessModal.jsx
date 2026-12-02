import React from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Copy, Check, ExternalLink, Globe, Send } from '@/components/ui/icons';
import { toast } from 'react-hot-toast';
import { useNavigate } from 'react-router-dom';
import { openPlatformLink } from '@/lib/platformNavigation';
import { QuotationEmailForm } from './QuotationSendEmail';

// Emitir no envía (Francisco, 2 de diciembre de 2026). Aquí se dice claro que al cliente no le ha llegado nada y se
// ofrece mandarla: por correo, revisando antes el mensaje, o copiando el enlace para WhatsApp.
const SuccessModal = ({ isOpen, onClose, link, quotationId }) => {
    const [copied, setCopied] = React.useState(false);
    const [step, setStep] = React.useState('issued');
    const navigate = useNavigate();
    React.useEffect(() => { if (isOpen) setStep('issued'); }, [isOpen]);

    const copyToClipboard = () => {
        navigator.clipboard.writeText(link);
        setCopied(true);
        toast.success("Enlace copiado");
        setTimeout(() => setCopied(false), 2000);
    };

    return (
        <Dialog open={isOpen} onOpenChange={onClose}>
            <DialogContent data-quotation-issued-dialog className="max-h-[90dvh] overflow-y-auto sm:max-w-lg rounded-2xl">
                <DialogHeader>
                    <DialogTitle className="text-xl font-bold flex items-center gap-2">
                        <div className="p-2 bg-green-500/10 rounded-lg">
                            <Check className="w-5 h-5 text-green-500" />
                        </div>
                        {step === 'sent' ? 'Propuesta enviada' : 'Propuesta emitida'}
                    </DialogTitle>
                    <DialogDescription className="text-zinc-500" data-quotation-issued-status>
                        {step === 'sent'
                            ? 'El correo ya salió al cliente con el enlace y el PDF.'
                            : step === 'email'
                                ? 'Revisa a quién va y qué dice. Nada sale hasta que lo envíes.'
                                : 'Quedó emitida, pero todavía no se le ha enviado al cliente. Tú decides cuándo y cómo.'}
                    </DialogDescription>
                </DialogHeader>

                {step === 'email' && quotationId
                    ? <QuotationEmailForm quotationId={quotationId} onSent={() => setStep('sent')} onCancel={() => setStep('issued')} />
                    : <>
                        <div className="flex items-center space-x-2 bg-zinc-50 dark:bg-zinc-900 p-4 rounded-xl border border-zinc-200 dark:border-zinc-800">
                            <div className="grid flex-1 gap-2 overflow-hidden">
                                <p className="text-xs font-medium text-zinc-400 flex items-center gap-2">
                                    <Globe className="w-3 h-3" /> Enlace de la propuesta
                                </p>
                                <input className="bg-transparent text-sm outline-none truncate" value={link} readOnly />
                            </div>
                            <Button size="icon" variant="ghost" onClick={copyToClipboard} className="shrink-0" aria-label="Copiar enlace">
                                {copied ? <Check className="w-4 h-4 text-green-500" /> : <Copy className="w-4 h-4" />}
                            </Button>
                        </div>

                        <DialogFooter className="flex-col gap-3 pt-4 sm:flex-row sm:justify-start">
                            {step === 'issued' && quotationId && (
                                <Button type="button" data-quotation-issued-email className="flex-1 rounded-xl h-12 font-bold" onClick={() => setStep('email')}>
                                    <Send className="w-4 h-4 mr-2" />
                                    Enviar por correo
                                </Button>
                            )}
                            <Button type="button" variant={step === 'issued' && quotationId ? 'secondary' : 'default'} className="flex-1 rounded-xl h-12" onClick={() => openPlatformLink(link, { navigate })}>
                                <ExternalLink className="w-4 h-4 mr-2" />
                                Ver propuesta
                            </Button>
                            <Button type="button" variant="ghost" className="rounded-xl h-12 px-6" onClick={onClose}>
                                Cerrar
                            </Button>
                        </DialogFooter>
                    </>}
            </DialogContent>
        </Dialog>
    );
};

export default SuccessModal;
