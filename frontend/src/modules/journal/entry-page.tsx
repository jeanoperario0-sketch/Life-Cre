import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { ChevronLeft, ImagePlus, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { ConfirmDelete } from '@/components/shared/confirm-delete'
import { FormField } from '@/components/shared/form-field'
import { ErrorState, LoadingState, errorMessage } from '@/components/shared/states'
import { useMember } from '@/app/guards'
import { MOOD_LABELS, formatTime } from '@/lib/format'
import { todayIn } from '@/lib/zoned-time'
import type { Me } from '@/modules/auth/api'
import { useMoodCheckins } from '@/modules/emotional-care/api'
import {
  ENTRY_TYPES,
  useAttach,
  useDeleteEntry,
  useDetach,
  useDiscardDraft,
  useDraft,
  useEntry,
  useSaveDraft,
  useSaveEntry,
  useTemplates,
  type Answer,
  type Draft,
  type Entry,
  type EntryInput,
  type EntryType,
} from './api'
import { FormError } from '@/components/shared/form-dialog'
import { fieldErrors } from '@/lib/field-errors'
import { TagInput, TemplatesDialog } from './journal-dialogs'
import { TYPE_LABEL } from './labels'
import { FormatBar, RichText } from './rich-text'

/** Journal editor (FR-JRN-001, 005, 006, 008; wireframe docs/ux/02-wireframes.md §5.2). */
const BODY_MAX = 20_000 // P-10
const AUTOSAVE_MS = 5_000 // P-11

export function EntryPage() {
  const me = useMember()
  const { id } = useParams()
  const [params] = useSearchParams()
  const entryId = id && id !== 'new' ? id : null
  const draftKey = entryId ?? 'new'
  const entry = useEntry(entryId)
  const draft = useDraft(draftKey)

  if ((entryId && entry.isPending) || draft.isPending) return <LoadingState label="Opening your entry" rows={5} />
  if (entry.error) return <ErrorState title="This entry didn't open" error={entry.error} onRetry={() => void entry.refetch()} />
  if (draft.error) return <ErrorState title="Your draft didn't load" error={draft.error} onRetry={() => void draft.refetch()} />

  const requested = params.get('type') as EntryType | null
  const type: EntryType = entry.data?.entry_type ?? draft.data?.entry_type ?? (requested && ENTRY_TYPES.includes(requested) ? requested : 'free')
  // A draft wins only when it is newer than the saved entry (FR-JRN-006).
  const useDraftData = draft.data && (!entry.data || draft.data.updated_at > entry.data.updated_at) ? draft.data : null
  return <Editor key={`${draftKey}-${entry.data?.version ?? 0}`} me={me} entry={entry.data ?? null} draft={useDraftData} type={type} draftKey={draftKey} />
}

interface Content {
  date: string
  title: string
  body: string
  items: string[]
  answers: Answer[]
}

function fromEntry(entry: Entry | null, type: EntryType, today: string): Content {
  return {
    date: entry?.entry_date ?? today,
    title: entry?.title ?? '',
    body: entry?.body ?? '',
    items: [...(entry?.items ?? []), '', '', ''].slice(0, 3),
    answers: entry?.answers ?? (type === 'reflection' ? [{ question: '', answer: '' }] : []),
  }
}

function fromDraft(d: Draft, base: Content): Content {
  if (d.entry_type === 'free') return { ...base, date: d.entry_date, title: d.title ?? '', body: d.body }
  try {
    const parsed: unknown = JSON.parse(d.body)
    if (d.entry_type === 'gratitude' && Array.isArray(parsed)) return { ...base, date: d.entry_date, items: [...parsed.map(String), '', '', ''].slice(0, 3) }
    if (d.entry_type === 'reflection' && Array.isArray(parsed)) return { ...base, date: d.entry_date, answers: parsed.map((a) => ({ question: String(a?.question ?? ''), answer: String(a?.answer ?? '') })) }
  } catch {
    /* an unreadable draft is ignored; the saved entry stays */
  }
  return base
}

function draftBody(type: EntryType, c: Content): string {
  if (type === 'gratitude') return JSON.stringify(c.items)
  if (type === 'reflection') return JSON.stringify(c.answers)
  return c.body
}

type Status = { kind: 'idle' } | { kind: 'saving' } | { kind: 'draft'; at: string } | { kind: 'saved'; at: string } | { kind: 'offline' } | { kind: 'failed' }

function Editor({ me, entry, draft, type, draftKey }: { me: Me; entry: Entry | null; draft: Draft | null; type: EntryType; draftKey: string }) {
  const navigate = useNavigate()
  const today = todayIn(me.time_zone)
  const base = fromEntry(entry, type, today)
  const [content, setContent] = useState<Content>(() => (draft ? fromDraft(draft, base) : base))
  const [tags, setTags] = useState<string[]>(entry?.tags.map((t) => t.name) ?? [])
  const [linkMood, setLinkMood] = useState<boolean>(!!entry?.mood_checkin_id)
  const [restored, setRestored] = useState(!!draft)
  const [dirty, setDirty] = useState(false)
  const [status, setStatus] = useState<Status>(draft ? { kind: 'draft', at: draft.updated_at } : entry ? { kind: 'saved', at: entry.updated_at } : { kind: 'idle' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [preview, setPreview] = useState(false)
  const [templates, setTemplates] = useState(false)
  const bodyRef = useRef<HTMLTextAreaElement>(null)
  const saveDraft = useSaveDraft(draftKey)
  const discard = useDiscardDraft(draftKey)
  const save = useSaveEntry()
  const remove = useDeleteEntry()
  const moods = useMoodCheckins()
  const todaysMood = moods.data?.find((m) => m.local_date === content.date) ?? null

  const edit = (patch: Partial<Content>) => {
    setContent((c) => ({ ...c, ...patch }))
    setDirty(true)
  }

  // Autosave P-11 after the last change, online only (FR-JRN-006). Never blocks leaving the page.
  useEffect(() => {
    if (!dirty) return
    const timer = setTimeout(() => {
      if (!navigator.onLine) return setStatus({ kind: 'offline' })
      setStatus({ kind: 'saving' })
      saveDraft.mutate(
        { entry_type: type, entry_date: content.date, title: type === 'free' ? content.title || null : null, body: draftBody(type, content) },
        { onSuccess: (d) => (setStatus({ kind: 'draft', at: d.updated_at }), setDirty(false)), onError: () => setStatus({ kind: 'failed' }) },
      )
    }, AUTOSAVE_MS)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- saves the latest content once typing pauses
  }, [content, dirty])

  const over = type === 'free' ? content.body.length - BODY_MAX : 0

  const submit = () => {
    const input: EntryInput = { entry_date: content.date, tags }
    if (type === 'free') Object.assign(input, { title: content.title.trim() || null, body: content.body })
    if (type === 'gratitude') input.items = content.items.map((i) => i.trim()).filter(Boolean)
    if (type === 'reflection') input.answers = content.answers.filter((a) => a.question.trim())
    if (linkMood && todaysMood && !entry?.mood_checkin_id) input.mood_checkin_id = todaysMood.id
    if (!linkMood && entry?.mood_checkin_id) input.mood_checkin_id = null
    if (!entry) input.entry_type = type
    setErrors({})
    save.mutate(
      { id: entry?.id, version: entry?.version, input },
      {
        onSuccess: (res) => {
          setDirty(false)
          toast.success('Entry saved')
          if (!entry) navigate(`/journal/${res.data.id}`, { replace: true })
        },
        onError: (e) => setErrors(fieldErrors(e)),
      },
    )
  }

  const statusText =
    status.kind === 'saving'
      ? 'Saving draft…'
      : status.kind === 'draft'
        ? `Draft saved · ${formatTime(status.at, me.time_zone, me.locale)}`
        : status.kind === 'saved'
          ? `Saved · ${formatTime(status.at, me.time_zone, me.locale)}`
          : status.kind === 'offline'
            ? "Not saved — you're offline"
            : status.kind === 'failed'
              ? "Draft not saved. Your text is still here; save the entry when you're ready."
              : ''

  return (
    <form
      noValidate
      className="mx-auto grid max-w-3xl gap-5"
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link to="/journal" className="inline-flex items-center gap-1 font-bold text-primary underline-offset-4 hover:underline">
          <ChevronLeft aria-hidden className="size-4" /> Journal
        </Link>
        <p role="status" className="tabular text-sm text-muted-foreground">
          {statusText}
        </p>
      </div>
      <h1 className="font-heading text-3xl font-bold">{entry ? `Edit ${TYPE_LABEL[type].toLowerCase()}` : TYPE_LABEL[type]}</h1>

      {restored ? (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-dashed border-plum/60 p-3 text-sm">
          <span className="flex-1">We restored your unsaved draft.</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={discard.isPending}
            onClick={() =>
              discard.mutate(undefined, {
                onSuccess: () => {
                  setContent(base)
                  setRestored(false)
                  setDirty(false)
                  setStatus(entry ? { kind: 'saved', at: entry.updated_at } : { kind: 'idle' })
                  toast('Draft discarded')
                },
              })
            }
          >
            Discard draft
          </Button>
        </div>
      ) : null}

      <FormField label="Date" error={errors.entry_date} className="max-w-xs">
        <Input type="date" value={content.date} max={today} onChange={(e) => e.target.value && edit({ date: e.target.value })} />
      </FormField>

      {type === 'free' ? (
        <>
          <FormField label="Title (optional)" error={errors.title}>
            <Input value={content.title} maxLength={200} onChange={(e) => edit({ title: e.target.value })} />
          </FormField>
          <div className="grid gap-1.5">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <Label htmlFor="entry-body" className="font-bold">
                Entry
              </Label>
              <div className="flex items-center gap-2">
                {!preview ? <FormatBar target={() => bodyRef.current} onChange={(body) => edit({ body })} /> : null}
                <Button type="button" variant="ghost" size="sm" aria-pressed={preview} onClick={() => setPreview((p) => !p)}>
                  {preview ? 'Edit' : 'Preview'}
                </Button>
              </div>
            </div>
            {preview ? (
              <div className="min-h-64 rounded-lg border bg-card p-4">{content.body.trim() ? <RichText text={content.body} /> : <p className="text-muted-foreground">Nothing to preview yet.</p>}</div>
            ) : (
              <Textarea
                id="entry-body"
                ref={bodyRef}
                value={content.body}
                onChange={(e) => edit({ body: e.target.value })}
                aria-describedby="entry-count"
                aria-invalid={over > 0 || !!errors.body}
                className="min-h-72 border-l-4 border-l-plum/70 text-base leading-relaxed md:text-lg"
              />
            )}
            <p id="entry-count" className={over > 0 ? 'tabular text-sm font-bold text-destructive' : 'tabular text-sm text-muted-foreground'}>
              {over > 0 ? `${over.toLocaleString(me.locale)} over the limit` : `${content.body.length.toLocaleString(me.locale)} / ${BODY_MAX.toLocaleString(me.locale)}`}
            </p>
            <FormError message={errors.body} />
          </div>
        </>
      ) : null}

      {type === 'gratitude' ? (
        <fieldset className="grid gap-2">
          <legend className="mb-1 font-bold">One to three things you're grateful for</legend>
          {content.items.map((item, i) => (
            <Input key={i} aria-label={`Gratitude item ${i + 1}`} value={item} maxLength={300} onChange={(e) => edit({ items: content.items.map((x, j) => (j === i ? e.target.value : x)) })} />
          ))}
          <FormError message={errors.items} />
        </fieldset>
      ) : null}

      {type === 'reflection' ? <Reflection answers={content.answers} onChange={(answers) => edit({ answers })} error={errors.answers} onManage={() => setTemplates(true)} /> : null}

      {todaysMood || entry?.mood_checkin_id ? (
        <div className="flex items-center gap-2">
          <Checkbox id="link-mood" checked={linkMood} onCheckedChange={(v) => setLinkMood(v === true)} />
          <Label htmlFor="link-mood">
            {entry?.mood_checkin_id && !todaysMood
              ? 'Linked to a mood check-in'
              : `Link this day's mood: ${MOOD_LABELS[todaysMood!.mood]} · ${formatTime(todaysMood!.occurred_at, me.time_zone, me.locale)}`}
          </Label>
        </div>
      ) : null}

      <TagInput value={tags} onChange={(t) => (setTags(t), setDirty(true))} error={errors.tags} />

      {entry ? <Attachments entry={entry} /> : <p className="text-sm text-muted-foreground">Save the entry to add images.</p>}

      <FormError message={errors.form} />
      <div className="flex flex-wrap items-center gap-3 border-t pt-4">
        {entry ? (
          <ConfirmDelete
            what="entry"
            disabled={remove.isPending}
            onConfirm={() =>
              remove.mutate(entry.id, { onSuccess: () => (toast('Entry deleted'), navigate('/journal', { replace: true })), onError: (e) => toast.error(errorMessage(e)) })
            }
          />
        ) : null}
        <Button type="submit" className="ml-auto" disabled={save.isPending || over > 0}>
          {save.isPending ? 'Saving…' : 'Save entry'}
        </Button>
      </div>
      {templates ? <TemplatesDialog onClose={() => setTemplates(false)} /> : null}
    </form>
  )
}

function Reflection({ answers, onChange, error, onManage }: { answers: Answer[]; onChange: (a: Answer[]) => void; error?: string; onManage: () => void }) {
  const templates = useTemplates()
  const pristine = answers.every((a) => !a.answer.trim())
  return (
    <fieldset className="grid gap-4">
      <legend className="mb-1 font-bold">Your reflection</legend>
      <div className="flex flex-wrap items-end gap-2">
        <label className="grid gap-1 text-sm">
          <span className="font-bold">Start from a template</span>
          <select
            defaultValue=""
            disabled={!templates.data?.length}
            onChange={(e) => {
              const t = templates.data?.find((x) => x.id === e.target.value)
              if (t && (pristine || confirmReplace())) onChange(t.questions.map((question) => ({ question, answer: '' })))
              e.target.value = ''
            }}
            className="h-9 rounded-md border border-input bg-background px-2 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <option value="">{templates.data?.length ? 'Choose a template' : 'No templates yet'}</option>
            {templates.data?.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
        <Button type="button" variant="ghost" size="sm" onClick={onManage}>
          Manage templates
        </Button>
      </div>
      {answers.map((a, i) => (
        <div key={i} className="grid gap-2 rounded-xl border-l-2 border-plum/70 pl-3">
          <div className="flex items-center gap-2">
            <Input aria-label={`Question ${i + 1}`} placeholder="Your question" value={a.question} maxLength={300} onChange={(e) => onChange(answers.map((x, j) => (j === i ? { ...x, question: e.target.value } : x)))} className="font-bold" />
            <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove question ${i + 1}`} disabled={answers.length === 1} onClick={() => onChange(answers.filter((_, j) => j !== i))}>
              <Trash2 aria-hidden />
            </Button>
          </div>
          <Textarea aria-label={`Answer ${i + 1}`} value={a.answer} onChange={(e) => onChange(answers.map((x, j) => (j === i ? { ...x, answer: e.target.value } : x)))} className="min-h-24" />
        </div>
      ))}
      <FormError message={error} />
      {answers.length < 20 ? (
        <Button type="button" variant="outline" className="justify-self-start" onClick={() => onChange([...answers, { question: '', answer: '' }])}>
          <Plus aria-hidden /> Add question
        </Button>
      ) : null}
    </fieldset>
  )
}

function confirmReplace(): boolean {
  // A native confirm is avoided (it blocks the page); replacing written answers is refused instead.
  toast('Clear your answers first to switch templates.')
  return false
}

/** FR-JRN-008: images only through the owner-checked endpoint; never cached by shared caches. */
function Attachments({ entry }: { entry: Entry }) {
  const attach = useAttach(entry.id)
  const detach = useDetach(entry.id)
  const input = useRef<HTMLInputElement>(null)
  const full = entry.attachments.length >= 20
  return (
    <section aria-labelledby="images-title" className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="images-title" className="font-bold">
          Images
        </h2>
        <input
          ref={input}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (file) attach.mutate(file, { onSuccess: () => toast.success('Image added'), onError: (err) => toast.error(errorMessage(err)) })
          }}
        />
        <Button type="button" variant="outline" size="sm" disabled={attach.isPending || full} onClick={() => input.current?.click()}>
          <ImagePlus aria-hidden /> {attach.isPending ? 'Adding…' : 'Add image'}
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">JPEG, PNG or WebP up to 10 MB, 20 per entry. Location and camera details are removed when you add an image.</p>
      {entry.attachments.length ? (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {entry.attachments.map((a, i) => (
            <li key={a.id} className="relative overflow-hidden rounded-xl border bg-muted">
              <img src={a.url} alt={`Image ${i + 1} in this entry`} loading="lazy" className="aspect-square w-full object-cover" />
              <Button
                type="button"
                variant="secondary"
                size="icon-sm"
                aria-label={`Remove image ${i + 1}`}
                className="absolute top-2 right-2"
                disabled={detach.isPending}
                onClick={() => detach.mutate(a.id, { onSuccess: () => toast('Image removed'), onError: (err) => toast.error(errorMessage(err)) })}
              >
                <Trash2 aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}
