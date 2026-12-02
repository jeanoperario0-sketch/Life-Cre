import { Download, Share, SquarePlus } from 'lucide-react'
import { toast } from 'sonner'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { needsManualInstall, promptInstall, usePwa } from './pwa'

/**
 * Account-menu entry for installing the web app (ADR-0015). Chromium browsers get the browser's own
 * prompt (PL-05); iOS Safari gets the Share-menu steps (PL-04); everywhere else nothing is shown.
 */
export function InstallMenuItem({ onShowSteps }: { onShowSteps: () => void }) {
  const { installPrompt } = usePwa()
  if (installPrompt) {
    return (
      <DropdownMenuItem
        onSelect={() => {
          void promptInstall().then((outcome) => {
            if (outcome === 'accepted') toast.success('Life OS installed')
          })
        }}
      >
        <Download aria-hidden />
        Install app
      </DropdownMenuItem>
    )
  }
  if (needsManualInstall()) {
    return (
      <DropdownMenuItem onSelect={onShowSteps}>
        <SquarePlus aria-hidden />
        Add to Home Screen
      </DropdownMenuItem>
    )
  }
  return null
}

export function InstallStepsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add Life OS to your Home Screen</DialogTitle>
          <DialogDescription>Safari adds apps from its Share menu. It opens full screen, like other apps.</DialogDescription>
        </DialogHeader>
        <ol className="space-y-3 text-sm">
          <li className="flex items-start gap-3">
            <span aria-hidden className="tabular grid size-6 shrink-0 place-items-center rounded-full bg-secondary font-bold">1</span>
            <span>
              Tap <Share aria-hidden className="inline size-4 align-text-bottom" /> <strong>Share</strong> in Safari&apos;s toolbar.
            </span>
          </li>
          <li className="flex items-start gap-3">
            <span aria-hidden className="tabular grid size-6 shrink-0 place-items-center rounded-full bg-secondary font-bold">2</span>
            <span>
              Scroll down and tap <strong>Add to Home Screen</strong>.
            </span>
          </li>
          <li className="flex items-start gap-3">
            <span aria-hidden className="tabular grid size-6 shrink-0 place-items-center rounded-full bg-secondary font-bold">3</span>
            <span>
              Tap <strong>Add</strong>.
            </span>
          </li>
        </ol>
        <DialogFooter>
          <Button onClick={() => onOpenChange(false)}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
