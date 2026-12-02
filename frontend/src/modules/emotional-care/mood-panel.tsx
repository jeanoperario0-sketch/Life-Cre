import { useRef, useState, type KeyboardEvent } from 'react'
import { Link } from 'react-router'
import { Pencil, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { ConfirmDelete } from '@/components/shared/confirm-delete'
import { ConflictDialog } from '@/components/shared/conflict-dialog'
import { FormField } from '@/components/shared/form-field'
import { EmptyState, ErrorState, LoadingState, errorMessage } from '@/components/shared/states'
import { formatLocalDate, formatTime } from '@/lib/format'
import { cn } from '@/lib/utils'
import { ApiError } from '@/services/api-client'
import type { Me } from '@/modules/auth/api'
import {
  MOOD_OPTIONS,
  moodCheckinSchema,
  useAddEmotionTag,
  useDeleteMood,
  useEmotionTags,
  useMoodCheckins,
  useSaveMood,
  type MoodCheckin,
  type TagRef,
} from './api'

/**
 * FR-EMO-001 / US-040, US-041. Records what the member reports. No interpretation, score or advice
 * follows any value (FR-EMO-005); the support link is always visible, never triggered by the value.
 */
export function MoodPanel({ me }: { me: Me }) {
  const list = useMoodCheckins()
  const remove = useDeleteMood()
  const [editing, setEditing] = useState<MoodCheckin | 'new' | null>(null)

  return (
    <div className="space-y-4">
      <Button onClick={() => setEditing('new')}>
        <Plus aria-hidden />
        Log how you feel
      </Button>
      <p className="text-sm">
        <Link to="/support" className="font-bold underline underline-offset-2">
          Need support? See resources
        </Link>
      </p>
      {list.isPending ? (
        <LoadingState label="Loading check-ins" rows={2} />
      ) : list.error ? (
        <ErrorState title="Check-ins didn't load" error={list.error} onRetry={() => void list.refetch()} />
      ) : list.data.length === 0 ? (
        <EmptyState title="No check-ins yet" description="Log how you feel. It takes a few seconds." />
      ) : (
        <ul className="divide-y rounded-lg border">
          {list.data.slice(0, 8).map((c) => (
            <li key={c.id} className="flex items-center gap-3 px-3 py-2 text-sm">
              <span className="min-w-0 flex-1">
                <span className="block font-bold">{c.label}</span>
                <span className="tabular text-muted-foreground">
                  {formatLocalDate(c.local_date, me.locale, 'short')} · {formatTime(c.occurred_at, me.time_zone, me.locale)}
                  {c.tags.length ? ` · ${c.tags.map((t) => t.name).join(', ')}` : ''}
                </span>
              </span>
              <Button variant="ghost" size="icon-sm" aria-label={`Edit check-in: ${c.label}`} onClick={() => setEditing(c)}>
                <Pencil aria-hidden />
              </Button>
              <ConfirmDelete
                what="check-in"
                disabled={remove.isPending}
                onConfirm={() => remove.mutate(c.id, { onSuccess: () => toast('Check-in deleted'), onError: (e) => toast.error(errorMessage(e)) })}
              />
            </li>
          ))}
        </ul>
      )}
      {editing ? <MoodDialog checkin={editing === 'new' ? null : editing} onClose={() => setEditing(null)} /> : null}
    </div>
  )
}

const tagKey = (t: TagRef) => ('code' in t ? `code:${t.code}` : `custom:${t.emotion_tag_id}`)

function MoodDialog({ checkin, onClose }: { checkin: MoodCheckin | null; onClose: () => void }) {
  const save = useSaveMood()
  const tags = useEmotionTags()
  const addTag = useAddEmotionTag()
  const [mood, setMood] = useState<number | null>(checkin?.mood ?? null)
  const [note, setNote] = useState(checkin?.note ?? '')
  const [selected, setSelected] = useState<TagRef[]>(
    checkin?.tags.map((t) => (t.code ? { code: t.code } : { emotion_tag_id: t.emotion_tag_id! })) ?? [],
  )
  const [newTag, setNewTag] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [conflict, setConflict] = useState<MoodCheckin | null>(null)
  const radios = useRef<Array<HTMLButtonElement | null>>([])

  const toggle = (t: TagRef) =>
    setSelected((cur) => (cur.some((x) => tagKey(x) === tagKey(t)) ? cur.filter((x) => tagKey(x) !== tagKey(t)) : [...cur, t]))

  const onRadioKey = (e: KeyboardEvent, index: number) => {
    const delta = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
    if (!delta) return
    e.preventDefault()
    const next = (index + delta + MOOD_OPTIONS.length) % MOOD_OPTIONS.length
    setMood(MOOD_OPTIONS[next].value)
    radios.current[next]?.focus()
  }

  const submit = (version?: number) => {
    if (mood === null) {
      setErrors({ mood: 'Choose how you feel.' })
      return
    }
    setErrors({})
    save.mutate(
      { mood, note: note.trim() || null, tags: selected, id: checkin?.id, version: version ?? checkin?.version },
      {
        onSuccess: () => {
          toast.success(checkin ? 'Check-in updated' : 'Mood saved')
          onClose()
        },
        onError: (error) => {
          if (error instanceof ApiError && error.code === 'version_conflict') {
            const parsed = moodCheckinSchema.safeParse(error.current)
            if (parsed.success) setConflict(parsed.data)
            return
          }
          if (error instanceof ApiError && error.fields) setErrors(Object.fromEntries(Object.entries(error.fields).map(([k, v]) => [k, v[0]])))
          else setErrors({ form: errorMessage(error) })
        },
      },
    )
  }

  const labelFor = (v: number | null) => MOOD_OPTIONS.find((o) => o.value === v)?.label ?? '—'

  return (
    <>
      <Dialog open onOpenChange={(open) => !open && onClose()}>
        <DialogContent>
          <form
            noValidate
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault()
              submit()
            }}
          >
            <DialogHeader>
              <DialogTitle>{checkin ? 'Edit check-in' : 'How do you feel?'}</DialogTitle>
              <DialogDescription>Only you can see this.</DialogDescription>
            </DialogHeader>
            {errors.form ? <p role="alert" className="text-sm font-bold text-destructive">{errors.form}</p> : null}
            <div>
              <div role="radiogroup" aria-label="Mood" aria-describedby={errors.mood ? 'mood-error' : undefined} className="grid grid-cols-5 gap-2">
                {MOOD_OPTIONS.map((o, i) => {
                  const checked = mood === o.value
                  const focusable = mood === null ? i === 2 : checked
                  return (
                    <button
                      key={o.value}
                      ref={(el) => {
                        radios.current[i] = el
                      }}
                      type="button"
                      role="radio"
                      aria-checked={checked}
                      tabIndex={focusable ? 0 : -1}
                      onClick={() => setMood(o.value)}
                      onKeyDown={(e) => onRadioKey(e, i)}
                      className={cn(
                        'min-h-12 rounded-xl border text-sm font-bold transition-colors',
                        checked ? 'border-plum bg-plum text-card' : 'border-input hover:border-plum',
                      )}
                    >
                      {o.label}
                    </button>
                  )
                })}
              </div>
              {errors.mood ? <p id="mood-error" role="alert" className="mt-1 text-sm font-bold text-destructive">{errors.mood}</p> : null}
            </div>

            <fieldset>
              <legend className="mb-2 font-bold">Feelings (optional)</legend>
              {tags.data ? (
                <div className="flex flex-wrap gap-2">
                  {[
                    ...tags.data.predefined.map((t) => ({ ref: { code: t.code } as TagRef, name: t.name })),
                    ...tags.data.custom.map((t) => ({ ref: { emotion_tag_id: t.id } as TagRef, name: t.name })),
                  ].map(({ ref, name }) => {
                    const on = selected.some((x) => tagKey(x) === tagKey(ref))
                    return (
                      <button
                        key={tagKey(ref)}
                        type="button"
                        aria-pressed={on}
                        onClick={() => toggle(ref)}
                        className={cn('min-h-9 rounded-full border px-3 text-sm', on ? 'border-plum bg-plum/10 font-bold' : 'border-input')}
                      >
                        {name}
                      </button>
                    )
                  })}
                </div>
              ) : (
                <LoadingState label="Loading feelings" rows={1} />
              )}
              <div className="mt-2 flex gap-2">
                <Input aria-label="Add your own feeling" placeholder="Add your own" value={newTag} maxLength={40} onChange={(e) => setNewTag(e.target.value)} />
                <Button
                  type="button"
                  variant="outline"
                  disabled={!newTag.trim() || addTag.isPending}
                  onClick={() =>
                    addTag.mutate(newTag.trim(), {
                      onSuccess: () => setNewTag(''),
                      onError: (e) => toast.error(errorMessage(e)),
                    })
                  }
                >
                  Add
                </Button>
              </div>
            </fieldset>

            <FormField label="Note (optional)" hint={`${note.length} / 1000`} error={errors.note}>
              <Textarea value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} />
            </FormField>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" disabled={save.isPending}>
                {save.isPending ? 'Saving…' : 'Save mood'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <ConflictDialog
        open={conflict !== null}
        mine={labelFor(mood)}
        saved={conflict ? conflict.label : ''}
        onKeepMine={() => {
          const version = conflict?.version
          setConflict(null)
          submit(version)
        }}
        onKeepSaved={() => {
          setConflict(null)
          onClose()
        }}
      />
    </>
  )
}
