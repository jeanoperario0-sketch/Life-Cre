import { useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router'
import { Clock, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { DialogFooter } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { ConfirmDelete } from '@/components/shared/confirm-delete'
import { FormField } from '@/components/shared/form-field'
import { JournalTabs } from '@/components/shared/journal-tabs'
import { PageHeader } from '@/components/shared/page-header'
import { EmptyState, ErrorState, LoadingState, errorMessage } from '@/components/shared/states'
import { useMember } from '@/app/guards'
import { formatLocalDate } from '@/lib/format'
import { formatDuration, todayIn } from '@/lib/zoned-time'
import { cn } from '@/lib/utils'
import { FormError, Shell } from '@/components/shared/form-dialog'
import { fieldErrors } from '@/lib/field-errors'
import {
  COURSE_STATUSES,
  ITEM_TYPES,
  LIBRARY_STATUSES,
  useArchiveSkill,
  useDeleteGrowth,
  useGrowth,
  useLogSession,
  useSaveGrowth,
  type Course,
  type GrowthKind,
  type LibraryItem,
  type Skill,
} from './api'

/** Growth (FR-DEV-001..003, docs/ux/01-navigation-and-journeys.md: /journal/growth). Learning goals (CR-03) are not part of it. */
const PARTS: [GrowthKind, string][] = [
  ['skills', 'Skills'],
  ['courses', 'Courses'],
  ['library-items', 'Library'],
]
const COURSE_WORDS: Record<Course['status'], string> = { planned: 'Planned', in_progress: 'In progress', completed: 'Completed', dropped: 'Dropped' }
const LIBRARY_WORDS: Record<LibraryItem['status'], string> = { want: 'Want to read', in_progress: 'In progress', finished: 'Finished', abandoned: 'Set aside' }
const TYPE_WORDS: Record<LibraryItem['item_type'], string> = { book: 'Book', audiobook: 'Audiobook', article: 'Article', podcast: 'Podcast', video: 'Video', other: 'Other' }
const NEW_LABEL: Record<GrowthKind, string> = { skills: 'New skill', courses: 'New course', 'library-items': 'Add to library' }

type Editing = { kind: GrowthKind; item: Skill | Course | LibraryItem | null } | { kind: 'log'; target: { field: string; id: string; name: string } } | null

export function GrowthPage() {
  const [params, setParams] = useSearchParams()
  const part = (PARTS.find(([k]) => k === params.get('part'))?.[0] ?? 'skills') as GrowthKind
  const [editing, setEditing] = useState<Editing>(null)
  const [archived, setArchived] = useState(false)

  return (
    <>
      <JournalTabs />
      <PageHeader
        title="Growth"
        description="Skills you're building, courses you're taking and what you're reading."
        actions={
          <Button onClick={() => setEditing({ kind: part, item: null })}>
            <Plus aria-hidden /> {NEW_LABEL[part]}
          </Button>
        }
      />
      <div role="radiogroup" aria-label="Show" className="mb-5 inline-flex flex-wrap gap-1 rounded-xl bg-muted p-1">
        {PARTS.map(([k, label]) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={part === k}
            onClick={() => setParams(k === 'skills' ? {} : { part: k })}
            className={cn('min-h-8 rounded-lg px-3 text-sm font-bold text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50', part === k && 'bg-card text-foreground shadow-raised')}
          >
            {label}
          </button>
        ))}
      </div>
      <GrowthList kind={part} archived={part === 'skills' && archived} onEdit={(item) => setEditing({ kind: part, item })} onLog={(target) => setEditing({ kind: 'log', target })} onNew={() => setEditing({ kind: part, item: null })} />
      {part === 'skills' ? (
        <Button variant="outline" className="mt-8" aria-pressed={archived} onClick={() => setArchived((a) => !a)}>
          {archived ? 'Show current skills' : 'Show archived skills'}
        </Button>
      ) : null}
      {editing?.kind === 'log' ? <LogDialog target={editing.target} onClose={() => setEditing(null)} /> : null}
      {editing && editing.kind !== 'log' ? <ItemDialog kind={editing.kind} item={editing.item} onClose={() => setEditing(null)} /> : null}
    </>
  )
}

function GrowthList({ kind, archived, onEdit, onLog, onNew }: { kind: GrowthKind; archived: boolean; onEdit: (i: Skill | Course | LibraryItem) => void; onLog: (t: { field: string; id: string; name: string }) => void; onNew: () => void }) {
  const me = useMember()
  const list = useGrowth(kind, archived)
  if (list.isPending) return <LoadingState label="Loading" rows={3} />
  if (list.error) return <ErrorState title="This list didn't load" error={list.error} onRetry={() => void list.refetch()} />
  if (!list.data.length) {
    if (archived) return <p className="text-muted-foreground">No archived skills.</p>
    const copy = {
      skills: ['No skills yet', 'Name something you want to get better at and rate where you are, from 1 to 5.'],
      courses: ['No courses yet', 'Add a course to track lessons as you go.'],
      'library-items': ['Your library is empty', 'Add a book, article or podcast you want to get to.'],
    }[kind]
    return <EmptyState title={copy[0]} description={copy[1]} action={<Button onClick={onNew}>{NEW_LABEL[kind]}</Button>} />
  }
  const field = { skills: 'skill_id', courses: 'course_id', 'library-items': 'library_item_id' }[kind]
  return (
    <ul className="grid gap-3 md:grid-cols-2">
      {list.data.map((raw) => {
        // One loose row type for the three kinds; each field is read only for its own kind.
        const item = raw as Skill & Omit<Course, 'progress_mode' | 'status'> & Omit<LibraryItem, 'progress_mode' | 'status'> & { progress_mode: string; status: string }
        const name = kind === 'skills' ? item.name : item.title
        return (
          <li key={item.id} className="grid gap-3 rounded-xl border bg-card p-4 shadow-raised">
            <div className="min-w-0">
              <h2 className="font-heading text-xl font-bold break-words">{name}</h2>
              <p className="text-sm text-muted-foreground">
                {kind === 'skills'
                  ? [item.life_area, `Level ${item.current_level} of 5 · aiming for ${item.target_level}`].filter(Boolean).join(' · ')
                  : kind === 'courses'
                    ? [COURSE_WORDS[item.status as Course['status']], item.provider].filter(Boolean).join(' · ')
                    : [TYPE_WORDS[item.item_type], LIBRARY_WORDS[item.status as LibraryItem['status']], item.creator, item.rating ? `${item.rating} of 5` : null].filter(Boolean).join(' · ')}
              </p>
            </div>
            {kind === 'skills' ? (
              <Meter label={`${name}: level ${item.current_level} of 5, target ${item.target_level}`} value={item.current_level * 20} mark={item.target_level * 20} />
            ) : item.percent !== null ? (
              <div className="grid gap-1">
                <Meter label={`${name} progress`} value={item.percent} />
                <p className="tabular text-sm text-muted-foreground">
                  {item.progress_mode === 'lessons'
                    ? `${item.lessons_done} of ${item.lessons_total} lessons · ${item.percent}%`
                    : item.progress_mode === 'pages'
                      ? `Page ${item.current_page} of ${item.total_pages} · ${item.percent}%`
                      : `${item.percent}%`}
                </p>
              </div>
            ) : null}
            <p className="tabular text-sm text-muted-foreground">
              {item.minutes_total ? `${formatDuration(item.minutes_total)} logged · last on ${formatLocalDate(item.last_session_on!, me.locale, 'short')}` : 'No time logged yet'}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => onLog({ field, id: item.id, name })}>
                <Clock aria-hidden /> Log time
              </Button>
              <Button variant="ghost" size="sm" onClick={() => onEdit(raw)} aria-label={`Edit ${name}`}>
                Edit
              </Button>
            </div>
          </li>
        )
      })}
    </ul>
  )
}

/** Progress bar with text beside it (never colour alone). `mark` shows a target. */
function Meter({ label, value, mark }: { label: string; value: number; mark?: number }) {
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={value} className="relative h-2 overflow-hidden rounded-full bg-track">
      <div className="h-full rounded-full bg-lagoon motion-safe:transition-[width]" style={{ width: `${Math.min(100, value)}%` }} />
      {mark !== undefined ? <div aria-hidden className="absolute inset-y-0 w-0.5 bg-foreground" style={{ left: `calc(${Math.min(100, mark)}% - 1px)` }} /> : null}
    </div>
  )
}

function ItemDialog({ kind, item, onClose }: { kind: GrowthKind; item: Skill | Course | LibraryItem | null; onClose: () => void }) {
  const save = useSaveGrowth(kind)
  const remove = useDeleteGrowth(kind)
  const archive = useArchiveSkill()
  const r = (item ?? {}) as Partial<Skill & Course & LibraryItem>
  const [f, setF] = useState<Record<string, string>>({
    name: r.name ?? '',
    life_area: r.life_area ?? '',
    current_level: String(r.current_level ?? 1),
    target_level: String(r.target_level ?? 3),
    notes: r.notes ?? '',
    title: r.title ?? '',
    provider: r.provider ?? '',
    url: r.url ?? '',
    creator: r.creator ?? '',
    item_type: r.item_type ?? 'book',
    status: r.status ?? (kind === 'courses' ? 'planned' : 'want'),
    progress_mode: r.progress_mode ?? (kind === 'courses' ? 'lessons' : 'pages'),
    done: String(kind === 'courses' ? (r.lessons_done ?? 0) : (r.current_page ?? 0)),
    total: String(kind === 'courses' ? (r.lessons_total ?? '') : (r.total_pages ?? '')),
    progress_percent: String(r.progress_percent ?? 0),
    rating: String(r.rating ?? ''),
    started_on: r.started_on ?? '',
    finished_on: r.finished_on ?? '',
  })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const set = (k: string) => (v: string) => setF((x) => ({ ...x, [k]: v }))
  const num = (v: string) => (v === '' ? null : Number(v))
  const counted = f.progress_mode !== 'percent'

  const input = (): Record<string, unknown> => {
    if (kind === 'skills') return { name: f.name, life_area: f.life_area || null, current_level: Number(f.current_level), target_level: Number(f.target_level), notes: f.notes || null }
    const progress = counted
      ? { [kind === 'courses' ? 'lessons_done' : 'current_page']: num(f.done), [kind === 'courses' ? 'lessons_total' : 'total_pages']: num(f.total), progress_percent: null }
      : { progress_percent: num(f.progress_percent) }
    if (kind === 'courses') return { title: f.title, provider: f.provider || null, url: f.url || null, status: f.status, progress_mode: f.progress_mode, ...progress, started_on: f.started_on || null, finished_on: f.finished_on || null }
    return { title: f.title, creator: f.creator || null, item_type: f.item_type, status: f.status, progress_mode: f.progress_mode, ...progress, rating: num(f.rating), notes: f.notes || null }
  }
  const e2 = (k: string) => errors[k] ?? (k === 'done' ? errors.lessons_done ?? errors.current_page : k === 'total' ? errors.lessons_total ?? errors.total_pages : undefined)
  const title = { skills: item ? 'Edit skill' : 'New skill', courses: item ? 'Edit course' : 'New course', 'library-items': item ? 'Edit library item' : 'Add to library' }[kind]
  const doneLabel = kind === 'courses' ? 'Lessons done' : 'Current page'
  const totalLabel = kind === 'courses' ? 'Total lessons' : 'Total pages'

  return (
    <Shell title={title} description={kind === 'skills' ? 'Rate yourself from 1 (just starting) to 5 (confident).' : 'Progress is counted or a percent. Changing status never changes progress.'} onClose={onClose}>
      <form
        noValidate
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          setErrors({})
          save.mutate({ id: item?.id, version: item?.version, input: input() }, { onSuccess: () => (toast.success('Saved'), onClose()), onError: (err) => setErrors(fieldErrors(err)) })
        }}
      >
        {kind === 'skills' ? (
          <>
            <Text label="Name" value={f.name} onChange={set('name')} error={errors.name} max={80} />
            <Text label="Life area (optional)" value={f.life_area} onChange={set('life_area')} error={errors.life_area} max={40} />
            <div className="grid grid-cols-2 gap-3">
              <Pick label="Current level" value={f.current_level} onChange={set('current_level')} options={['1', '2', '3', '4', '5'].map((v) => [v, v])} />
              <Pick label="Target level" value={f.target_level} onChange={set('target_level')} options={['1', '2', '3', '4', '5'].map((v) => [v, v])} />
            </div>
          </>
        ) : (
          <>
            <Text label="Title" value={f.title} onChange={set('title')} error={errors.title} max={kind === 'courses' ? 200 : 300} />
            {kind === 'courses' ? (
              <>
                <Text label="Provider (optional)" value={f.provider} onChange={set('provider')} error={errors.provider} max={120} />
                <Text label="Web address (optional)" value={f.url} onChange={set('url')} error={errors.url} max={2048} type="url" />
              </>
            ) : (
              <>
                <Text label="Author or creator (optional)" value={f.creator} onChange={set('creator')} error={errors.creator} max={200} />
                <Pick label="Type" value={f.item_type} onChange={set('item_type')} options={ITEM_TYPES.map((t) => [t, TYPE_WORDS[t]])} />
              </>
            )}
            <Pick
              label="Status"
              value={f.status}
              onChange={set('status')}
              options={kind === 'courses' ? COURSE_STATUSES.map((s) => [s, COURSE_WORDS[s]]) : LIBRARY_STATUSES.map((s) => [s, LIBRARY_WORDS[s]])}
            />
            <Pick
              label="Track progress by"
              value={f.progress_mode}
              onChange={set('progress_mode')}
              options={[[kind === 'courses' ? 'lessons' : 'pages', kind === 'courses' ? 'Lessons' : 'Pages'], ['percent', 'Percent']]}
            />
            {counted ? (
              <div className="grid grid-cols-2 gap-3">
                <Text label={doneLabel} value={f.done} onChange={set('done')} error={e2('done')} type="number" />
                <Text label={totalLabel} value={f.total} onChange={set('total')} error={e2('total')} type="number" />
              </div>
            ) : (
              <Text label="Percent done" value={f.progress_percent} onChange={set('progress_percent')} error={errors.progress_percent} type="number" />
            )}
            {kind === 'courses' ? (
              <div className="grid grid-cols-2 gap-3">
                <Text label="Started (optional)" value={f.started_on} onChange={set('started_on')} error={errors.started_on} type="date" />
                <Text label="Finished (optional)" value={f.finished_on} onChange={set('finished_on')} error={errors.finished_on} type="date" />
              </div>
            ) : (
              <Pick label="Rating (optional)" value={f.rating} onChange={set('rating')} options={[['', 'No rating'], ...['1', '2', '3', '4', '5'].map((v) => [v, `${v} of 5`] as [string, string])]} />
            )}
          </>
        )}
        {kind !== 'courses' ? (
          <FormField label="Notes (optional)" error={errors.notes}>
            <Textarea value={f.notes} maxLength={1000} onChange={(e) => set('notes')(e.target.value)} />
          </FormField>
        ) : null}
        <FormError message={errors.form} />
        <DialogFooter className="items-center">
          {item ? (
            <span className="mr-auto flex items-center gap-1">
              {kind === 'skills' ? (
                <Button
                  type="button"
                  variant="ghost"
                  disabled={archive.isPending}
                  onClick={() => {
                    const archived = !(item as Skill).archived_at
                    archive.mutate({ id: item.id, archived }, { onSuccess: () => (toast(archived ? 'Skill archived' : 'Skill restored'), onClose()), onError: (err) => toast.error(errorMessage(err)) })
                  }}
                >
                  {(item as Skill).archived_at ? 'Restore' : 'Archive'}
                </Button>
              ) : null}
              <ConfirmDelete
                what={kind === 'skills' ? 'skill' : kind === 'courses' ? 'course' : 'library item'}
                disabled={remove.isPending}
                onConfirm={() => remove.mutate(item.id, { onSuccess: () => (toast('Deleted'), onClose()), onError: (err) => toast.error(errorMessage(err)) })}
              />
            </span>
          ) : null}
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={save.isPending}>
            {save.isPending ? 'Saving…' : 'Save'}
          </Button>
        </DialogFooter>
      </form>
    </Shell>
  )
}

function LogDialog({ target, onClose }: { target: { field: string; id: string; name: string }; onClose: () => void }) {
  const me = useMember()
  const log = useLogSession()
  const [date, setDate] = useState(todayIn(me.time_zone))
  const [minutes, setMinutes] = useState('30')
  const [note, setNote] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  return (
    <Shell title={`Log time: ${target.name}`} description="Time spent learning, on any day up to today." onClose={onClose}>
      <form
        noValidate
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          log.mutate(
            { [target.field]: target.id, local_date: date, duration_minutes: Number(minutes), note: note.trim() || null },
            { onSuccess: () => (toast.success('Time logged'), onClose()), onError: (err) => setErrors(fieldErrors(err)) },
          )
        }}
      >
        <div className="grid grid-cols-2 gap-3">
          <Text label="Date" value={date} onChange={setDate} error={errors.local_date} type="date" />
          <Text label="Minutes" value={minutes} onChange={setMinutes} error={errors.duration_minutes} type="number" />
        </div>
        <FormField label="Note (optional)" error={errors.note}>
          <Textarea value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} />
        </FormField>
        <FormError message={errors.form ?? errors.skill_id ?? errors.course_id ?? errors.library_item_id} />
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={log.isPending}>
            {log.isPending ? 'Saving…' : 'Log time'}
          </Button>
        </DialogFooter>
      </form>
    </Shell>
  )
}

function Text({ label, value, onChange, error, max, type = 'text' }: { label: string; value: string; onChange: (v: string) => void; error?: string; max?: number; type?: string }) {
  return (
    <FormField label={label} error={error}>
      <Input type={type} value={value} maxLength={max} inputMode={type === 'number' ? 'numeric' : undefined} onChange={(e) => onChange(e.target.value)} />
    </FormField>
  )
}

function Pick({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: (readonly [string, string])[] }): ReactNode {
  return (
    <FormField label={label}>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-10 w-full rounded-lg border border-input bg-card px-3 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </FormField>
  )
}
