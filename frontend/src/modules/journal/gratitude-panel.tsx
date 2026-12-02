import { useState } from 'react'
import { Plus } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { ConfirmDelete } from '@/components/shared/confirm-delete'
import { EmptyState, ErrorState, LoadingState, errorMessage } from '@/components/shared/states'
import { formatLocalDate, formatTime } from '@/lib/format'
import { todayIn } from '@/lib/zoned-time'
import { ApiError } from '@/services/api-client'
import type { Me } from '@/modules/auth/api'
import { useMoodCheckins } from '@/modules/emotional-care/api'
import { useDeleteGratitude, useGratitudeEntries, useSaveGratitude } from './api'

/** FR-EMO-002 / US-042, with an optional link to today's mood check-in (FR-JRN-001). */
export function GratitudePanel({ me }: { me: Me }) {
  const list = useGratitudeEntries()
  const remove = useDeleteGratitude()
  const [open, setOpen] = useState(false)

  return (
    <div className="space-y-4">
      <Button onClick={() => setOpen(true)}>
        <Plus aria-hidden />
        Add gratitude
      </Button>
      {list.isPending ? (
        <LoadingState label="Loading gratitude" rows={2} />
      ) : list.error ? (
        <ErrorState title="Gratitude didn't load" error={list.error} onRetry={() => void list.refetch()} />
      ) : list.data.length === 0 ? (
        <EmptyState title="Nothing written yet" description="Name one good thing from today." />
      ) : (
        <ul className="space-y-2">
          {list.data.slice(0, 5).map((entry) => (
            <li key={entry.id} className="flex items-start gap-3 rounded-lg border px-3 py-2 text-sm">
              <div className="min-w-0 flex-1">
                <p className="tabular mb-1 text-xs text-muted-foreground">
                  {formatLocalDate(entry.entry_date, me.locale, 'short')}
                  {entry.mood_checkin_id ? ' · linked to a mood check-in' : ''}
                </p>
                <ol className="list-decimal space-y-0.5 pl-5">
                  {entry.items.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ol>
              </div>
              <ConfirmDelete
                what="gratitude entry"
                disabled={remove.isPending}
                onConfirm={() => remove.mutate(entry.id, { onSuccess: () => toast('Gratitude entry deleted'), onError: (e) => toast.error(errorMessage(e)) })}
              />
            </li>
          ))}
        </ul>
      )}
      {open ? <GratitudeDialog me={me} onClose={() => setOpen(false)} /> : null}
    </div>
  )
}

function GratitudeDialog({ me, onClose }: { me: Me; onClose: () => void }) {
  const save = useSaveGratitude()
  const moods = useMoodCheckins()
  const today = todayIn(me.time_zone)
  const latestToday = moods.data?.find((m) => m.local_date === today) ?? null
  const [items, setItems] = useState(['', '', ''])
  const [link, setLink] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const filled = items.map((i) => i.trim()).filter(Boolean)

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    if (filled.length === 0) {
      setError('Add at least one thing you are grateful for.')
      return
    }
    setError(null)
    save.mutate(
      { items: filled, mood_checkin_id: link && latestToday ? latestToday.id : null },
      {
        onSuccess: () => {
          toast.success('Gratitude saved')
          onClose()
        },
        onError: (e) => setError(e instanceof ApiError && e.fields ? Object.values(e.fields)[0][0] : errorMessage(e)),
      },
    )
  }

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        <form onSubmit={submit} noValidate className="grid gap-4">
          <DialogHeader>
            <DialogTitle>What are you grateful for?</DialogTitle>
            <DialogDescription>One to three things. Only you can see this.</DialogDescription>
          </DialogHeader>
          <ol className="grid gap-2">
            {items.map((value, i) => (
              <li key={i} className="flex items-center gap-2">
                <span aria-hidden className="tabular w-5 text-muted-foreground">
                  {i + 1}.
                </span>
                <Input
                  aria-label={`Gratitude item ${i + 1}${i === 0 ? '' : ' (optional)'}`}
                  value={value}
                  maxLength={300}
                  onChange={(e) => setItems((cur) => cur.map((v, j) => (j === i ? e.target.value : v)))}
                  aria-invalid={error && i === 0 ? true : undefined}
                  aria-describedby={error && i === 0 ? 'gratitude-error' : undefined}
                />
              </li>
            ))}
          </ol>
          {error ? (
            <p id="gratitude-error" role="alert" className="text-sm font-bold text-destructive">
              {error}
            </p>
          ) : null}
          {latestToday ? (
            <div className="flex items-center gap-3">
              <Checkbox id="link-mood" checked={link} onCheckedChange={(v) => setLink(v === true)} />
              <label htmlFor="link-mood" className="text-sm">
                Link to today&apos;s mood: {latestToday.label} · {formatTime(latestToday.occurred_at, me.time_zone, me.locale)}
              </label>
            </div>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending || filled.length === 0}>
              {save.isPending ? 'Saving…' : 'Save'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
