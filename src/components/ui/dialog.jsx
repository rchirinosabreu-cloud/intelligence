import * as React from "react"
import * as DialogPrimitive from "@radix-ui/react-dialog"
import { X } from '@/components/ui/icons'

import { cn } from "@/lib/utils"

const Dialog = ({ open, defaultOpen, onOpenChange, ...props }) => (
  <DialogPrimitive.Root
    open={open}
    defaultOpen={defaultOpen}
    onOpenChange={onOpenChange}
    {...props}
  />
)

const DialogTrigger = DialogPrimitive.Trigger

const DialogPortal = DialogPrimitive.Portal

const DialogClose = DialogPrimitive.Close

/**
 * Cómo aparece y se va toda ventana de la plataforma (Rodny, 4 de diciembre de 2026): se funde y crece un poco
 * desde el centro, como «Nueva tarea». La ventana centrada usa -translate-x/y-1/2 y la animación reemplaza ese
 * transform mientras corre, así que el desplazamiento inicial (-50% / -48%) es obligatorio: sin él la ventana
 * entra desde abajo a la derecha. Cualquier ventana hecha a mano con Radix usa estas dos clases.
 */
export const dialogMotion = "duration-200 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[state=closed]:slide-out-to-left-1/2 data-[state=closed]:slide-out-to-top-[48%] data-[state=open]:slide-in-from-left-1/2 data-[state=open]:slide-in-from-top-[48%]"
export const dialogOverlayMotion = "duration-200 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0"

const DialogOverlay = React.forwardRef(({ className, ...props }, ref) => (
  <DialogPrimitive.Overlay
    ref={ref}
    className={cn(
      // Above the header (z-50) and the sidebar (z-[60]) on every viewport; specific dialogs may raise it further.
      "fixed inset-0 z-[70] bg-black/50 backdrop-blur-sm", dialogOverlayMotion,
      className
    )}
    {...props}
  />
))
DialogOverlay.displayName = DialogPrimitive.Overlay.displayName

/**
 * El calendario compartido se dibuja en su propio portal, fuera del diálogo, para que el scroll del panel no lo
 * recorte. Elegir un día es interactuar «fuera», así que sin esto el diálogo se cerraría al pulsar una fecha
 * (Rodny, 23 de septiembre de 2026). Vale para cualquier diálogo de la plataforma, no solo el de tareas.
 */
const isInsideSharedCalendar = (event) => {
  const target = event?.detail?.originalEvent?.target ?? event?.target;
  return target instanceof Element && Boolean(target.closest('#brain-datepicker-portal'));
};

const keepOpenForCalendar = (handler) => (event) => {
  if (isInsideSharedCalendar(event)) {
    event.preventDefault();
    return;
  }
  handler?.(event);
};

const DialogContent = React.forwardRef(({
  className,
  overlayClassName,
  children,
  showCloseButton = true,
  closeLabel = "Cerrar",
  onPointerDownOutside,
  onFocusOutside,
  onInteractOutside,
  ...props
}, ref) => (
  <DialogPortal>
    <DialogOverlay className={overlayClassName} />
    <DialogPrimitive.Content
      ref={ref}
      onPointerDownOutside={keepOpenForCalendar(onPointerDownOutside)}
      onFocusOutside={keepOpenForCalendar(onFocusOutside)}
      onInteractOutside={keepOpenForCalendar(onInteractOutside)}
      className={cn(
        "fixed left-[50%] top-[50%] z-[71] grid max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-lg translate-x-[-50%] translate-y-[-50%] gap-4 overflow-y-auto overscroll-contain border bg-background p-6 shadow-lg sm:rounded-xl",
        dialogMotion,
        className
      )}
      {...props}
    >
      {children}
      {showCloseButton && (
        <DialogPrimitive.Close
          aria-label={closeLabel}
          className="absolute right-2 top-2 inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl opacity-70 ring-offset-background transition-opacity hover:bg-zinc-100 hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none data-[state=open]:bg-accent data-[state=open]:text-muted-foreground dark:hover:bg-zinc-800 sm:right-3 sm:top-3"
        >
          <X className="h-4 w-4" />
          <span className="sr-only">{closeLabel}</span>
        </DialogPrimitive.Close>
      )}
    </DialogPrimitive.Content>
  </DialogPortal>
))
DialogContent.displayName = DialogPrimitive.Content.displayName

const DialogHeader = ({
  className,
  ...props
}) => (
  <div
    className={cn(
      "flex flex-col space-y-1.5 text-center sm:text-left",
      className
    )}
    {...props}
  />
)
DialogHeader.displayName = "DialogHeader"

const DialogFooter = ({
  className,
  ...props
}) => (
  <div
    className={cn(
      "flex flex-col-reverse sm:flex-row sm:justify-end sm:space-x-2",
      className
    )}
    {...props}
  />
)
DialogFooter.displayName = "DialogFooter"

const DialogTitle = React.forwardRef(({ className, ...props }, ref) => (
  <DialogPrimitive.Title
    ref={ref}
    className={cn(
      "text-lg font-semibold leading-none tracking-tight",
      className
    )}
    {...props}
  />
))
DialogTitle.displayName = DialogPrimitive.Title.displayName

const DialogDescription = React.forwardRef(({ className, ...props }, ref) => (
  <DialogPrimitive.Description
    ref={ref}
    className={cn("text-sm text-muted-foreground", className)}
    {...props}
  />
))
DialogDescription.displayName = DialogPrimitive.Description.displayName

export {
  Dialog,
  DialogPortal,
  DialogOverlay,
  DialogClose,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
}
