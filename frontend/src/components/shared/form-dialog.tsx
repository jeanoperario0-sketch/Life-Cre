import type { ReactNode } from 'react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'

/** Dialog frame and form error line shared by the journal and personal-development modules. */
export function FormError({ message }: { message?: string }) {
  return message ? (
    <p role="alert" className="text-sm font-bold text-destructive">
      {message}
    </p>
  ) : null
}

export function Shell({ title, description, onClose, children, wide }: { title: string; description: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className={wide ? 'max-h-[90dvh] overflow-y-auto sm:max-w-2xl' : 'max-h-[90dvh] overflow-y-auto'}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  )
}
