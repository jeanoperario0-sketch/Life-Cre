import { useEffect, useRef, useState } from 'react'
import { Pin, Plus, Search } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { DialogFooter } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { ConfirmDelete } from '@/components/shared/confirm-delete'
import { FormField } from '@/components/shared/form-field'
import { JournalTabs } from '@/components/shared/journal-tabs'
import { PageHeader } from '@/components/shared/page-header'
import { EmptyState, ErrorState, LoadingState, errorMessage } from '@/components/shared/states'
import { useDeleteNote, useNote, useNoteSearch, useNotes, useSaveNote, useTags, type Note, type NoteSummary } from './api'
import { FormError, Shell } from '@/components/shared/form-dialog'
import { fieldErrors } from '@/lib/field-errors'
import { TagInput } from './journal-dialogs'
import { FormatBar, RichText } from './rich-text'

/** Notes (FR-JRN-007): undated, pinned first. Text is encrypted at rest like entries (ADR-0008). */
export function NotesPage() {
  const [typed, setTyped] = useState('')
  const [q, setQ] = useState('')
  const [tagId, setTagId] = useState('')
  const [open, setOpen] = useState<string | 'new' | null>(null)
  useEffect(() => {
    const t = setTimeout(() => setQ(typed.trim()), 400)
    return () => clearTimeout(t)
  }, [typed])
  const searching = q.length >= 2
  const list = useNotes(tagId)
  const search = useNoteSearch(q, tagId)
  const source = searching ? search : list
  const tags = useTags()
  const notes = source.data?.pages.flatMap((p) => p.data) ?? []

  return (
    <>
      <JournalTabs />
      <PageHeader
        title="Notes"
        description="Lists, ideas and anything without a date."
        actions={
          <Button onClick={() => setOpen('new')}>
            <Plus aria-hidden /> New note
          </Button>
        }
      />
      <div role="search" className="mb-6 flex flex-wrap items-end gap-3">
        <label className="relative block min-w-56 flex-1">
          <span className="sr-only">Search your notes</span>
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input type="search" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Search your notes" className="pl-9" />
        </label>
        <label className="grid gap-1 text-sm">
          <span className="font-bold">Tag</span>
          <select
            value={tagId}
            onChange={(e) => setTagId(e.target.value)}
            className="h-9 rounded-md border border-input bg-background px-2 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <option value="">Any tag</option>
            {tags.data?.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      {source.isPending && (!searching || search.fetchStatus !== 'idle') ? (
        <LoadingState label="Loading notes" rows={3} />
      ) : source.error ? (
        <ErrorState title="Notes didn't load" error={source.error} onRetry={() => void source.refetch()} />
      ) : notes.length === 0 ? (
        searching ? (
          <p role="status" className="text-muted-foreground">
            No notes contain “{q}”.
          </p>
        ) : tagId ? (
          <p className="text-muted-foreground">No notes with this tag.</p>
        ) : (
          <EmptyState title="No notes yet" description="Keep a list, an idea or a quote here." action={<Button onClick={() => setOpen('new')}>New note</Button>} />
        )
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {notes.map((n) => (
            <NoteCard key={n.id} note={n} onOpen={() => setOpen(n.id)} />
          ))}
        </ul>
      )}
      {source.hasNextPage ? (
        <div className="mt-6 text-center">
          <Button variant="outline" disabled={source.isFetchingNextPage} onClick={() => void source.fetchNextPage()}>
            {searching ? 'Search older notes' : 'Load more notes'}
          </Button>
        </div>
      ) : null}
      {open ? <NoteDialog noteId={open === 'new' ? null : open} onClose={() => setOpen(null)} /> : null}
    </>
  )
}

function NoteCard({ note, onOpen }: { note: NoteSummary; onOpen: () => void }) {
  return (
    <li className="relative rounded-xl border bg-card p-4 shadow-raised focus-within:ring-3 focus-within:ring-ring/50">
      <button type="button" onClick={onOpen} className="block w-full text-left outline-none after:absolute after:inset-0 after:content-['']">
        <span className="flex items-start gap-2">
          <span className="min-w-0 flex-1 font-heading text-lg font-bold break-words">{note.title ?? note.preview ?? 'Untitled note'}</span>
          {note.is_pinned ? (
            <span className="inline-flex items-center gap-1 text-sm text-muted-foreground">
              <Pin aria-hidden className="size-3.5" /> Pinned
            </span>
          ) : null}
        </span>
        {note.title && note.preview ? <span className="mt-1 block break-words text-muted-foreground">{note.preview}</span> : null}
      </button>
      {note.tags.length ? (
        <span className="mt-2 flex flex-wrap gap-1.5">
          {note.tags.map((t) => (
            <span key={t.id} className="rounded-full bg-muted px-2 py-0.5 text-xs font-bold">
              #{t.name}
            </span>
          ))}
        </span>
      ) : null}
    </li>
  )
}

function NoteDialog({ noteId, onClose }: { noteId: string | null; onClose: () => void }) {
  const note = useNote(noteId)
  return (
    <Shell title={noteId ? 'Edit note' : 'New note'} description="Only you can read your notes." onClose={onClose} wide>
      {noteId && note.isPending ? (
        <LoadingState label="Loading note" rows={3} />
      ) : note.error ? (
        <ErrorState title="This note didn't open" error={note.error} onRetry={() => void note.refetch()} />
      ) : (
        <NoteForm note={note.data ?? null} onClose={onClose} />
      )}
    </Shell>
  )
}

function NoteForm({ note, onClose }: { note: Note | null; onClose: () => void }) {
  const save = useSaveNote()
  const remove = useDeleteNote()
  const [title, setTitle] = useState(note?.title ?? '')
  const [body, setBody] = useState(note?.body ?? '')
  const [pinned, setPinned] = useState(note?.is_pinned ?? false)
  const [tags, setTags] = useState(note?.tags.map((t) => t.name) ?? [])
  const [preview, setPreview] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const ref = useRef<HTMLTextAreaElement>(null)
  return (
    <form
      noValidate
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault()
        if (!body.trim()) return setErrors({ body: 'Write something before you save.' })
        save.mutate(
          { id: note?.id, version: note?.version, input: { title: title.trim() || null, body, is_pinned: pinned, tags } },
          { onSuccess: () => (toast.success('Note saved'), onClose()), onError: (err) => setErrors(fieldErrors(err)) },
        )
      }}
    >
      <FormField label="Title (optional)" error={errors.title}>
        <Input value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
      </FormField>
      <div className="grid gap-1.5">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <Label htmlFor="note-body" className="font-bold">
            Note
          </Label>
          <div className="flex items-center gap-2">
            {!preview ? <FormatBar target={() => ref.current} onChange={setBody} /> : null}
            <Button type="button" variant="ghost" size="sm" aria-pressed={preview} onClick={() => setPreview((p) => !p)}>
              {preview ? 'Edit' : 'Preview'}
            </Button>
          </div>
        </div>
        {preview ? (
          <div className="min-h-40 rounded-lg border p-3">{body.trim() ? <RichText text={body} /> : <p className="text-muted-foreground">Nothing to preview yet.</p>}</div>
        ) : (
          <Textarea id="note-body" ref={ref} value={body} onChange={(e) => setBody(e.target.value)} aria-invalid={!!errors.body} className="min-h-40" />
        )}
        <FormError message={errors.body} />
      </div>
      <div className="flex items-center gap-2">
        <Checkbox id="note-pinned" checked={pinned} onCheckedChange={(v) => setPinned(v === true)} />
        <Label htmlFor="note-pinned">Pin to the top</Label>
      </div>
      <TagInput value={tags} onChange={setTags} error={errors.tags} />
      <FormError message={errors.form} />
      <DialogFooter className="items-center">
        {note ? (
          <span className="mr-auto">
            <ConfirmDelete what="note" disabled={remove.isPending} onConfirm={() => remove.mutate(note.id, { onSuccess: () => (toast('Note deleted'), onClose()), onError: (e) => toast.error(errorMessage(e)) })} />
          </span>
        ) : null}
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? 'Saving…' : 'Save note'}
        </Button>
      </DialogFooter>
    </form>
  )
}
