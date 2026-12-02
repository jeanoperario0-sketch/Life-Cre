import { useState, type KeyboardEvent } from 'react'
import { Plus, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { DialogFooter } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { ConfirmDelete } from '@/components/shared/confirm-delete'
import { FormField } from '@/components/shared/form-field'
import { FormError, Shell } from '@/components/shared/form-dialog'
import { ErrorState, LoadingState, errorMessage } from '@/components/shared/states'
import { fieldErrors } from '@/lib/field-errors'
import { useDeleteTag, useDeleteTemplate, useSaveTemplate, useTags, useTemplates, type ReflectionTemplate } from './api'

/** Tags are stored without encryption so they can filter (ADR-0008 §5); the hint says so. */
export function TagInput({ value, onChange, error }: { value: string[]; onChange: (tags: string[]) => void; error?: string }) {
  const [draft, setDraft] = useState('')
  const add = () => {
    const name = draft.trim().replace(/^#/, '')
    if (name && !value.some((t) => t.toLowerCase() === name.toLowerCase()) && value.length < 10) onChange([...value, name.slice(0, 40)])
    setDraft('')
  }
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault()
      add()
    } else if (e.key === 'Backspace' && !draft && value.length) onChange(value.slice(0, -1))
  }
  return (
    <div className="grid gap-2">
      {value.length ? (
        <ul aria-label="Tags" className="flex flex-wrap gap-1.5">
          {value.map((t) => (
            <li key={t} className="inline-flex items-center gap-1 rounded-full bg-muted py-0.5 pr-1 pl-2.5 text-sm font-bold">
              #{t}
              <Button type="button" variant="ghost" size="icon-xs" aria-label={`Remove tag ${t}`} onClick={() => onChange(value.filter((x) => x !== t))}>
                <X aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      <FormField label="Add a tag" hint="Press Enter to add. Tags help you filter and are stored without encryption, so keep them to short labels." error={error}>
        <Input value={draft} maxLength={40} onChange={(e) => setDraft(e.target.value)} onKeyDown={onKey} onBlur={add} />
      </FormField>
    </div>
  )
}

/* ---------------------------------------------------------------- reflection templates (ADR-0020) */

export function TemplatesDialog({ onClose }: { onClose: () => void }) {
  const list = useTemplates()
  const [editing, setEditing] = useState<ReflectionTemplate | 'new' | null>(null)
  const remove = useDeleteTemplate()
  if (editing) return <TemplateEditor template={editing === 'new' ? null : editing} onDone={() => setEditing(null)} onClose={onClose} />
  return (
    <Shell title="Reflection templates" description="Your own questions to answer when you reflect. Entries keep their copy of the questions, so changing a template never changes past entries." onClose={onClose}>
      {list.isPending ? (
        <LoadingState label="Loading templates" rows={2} />
      ) : list.error ? (
        <ErrorState title="Templates didn't load" error={list.error} onRetry={() => void list.refetch()} />
      ) : list.data.length === 0 ? (
        <p className="text-muted-foreground">No templates yet. Write the questions you want to come back to, like “What went well this week?”.</p>
      ) : (
        <ul className="divide-y rounded-xl border">
          {list.data.map((t) => (
            <li key={t.id} className="flex items-center gap-2 p-3">
              <button type="button" className="min-w-0 flex-1 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50" onClick={() => setEditing(t)}>
                <span className="block font-bold break-words">{t.name}</span>
                <span className="text-sm text-muted-foreground">{t.questions.length === 1 ? '1 question' : `${t.questions.length} questions`}</span>
              </button>
              <ConfirmDelete what="template" disabled={remove.isPending} onConfirm={() => remove.mutate(t.id, { onSuccess: () => toast('Template deleted'), onError: (e) => toast.error(errorMessage(e)) })} />
            </li>
          ))}
        </ul>
      )}
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Close
        </Button>
        <Button onClick={() => setEditing('new')}>
          <Plus aria-hidden /> New template
        </Button>
      </DialogFooter>
    </Shell>
  )
}

function TemplateEditor({ template, onDone, onClose }: { template: ReflectionTemplate | null; onDone: () => void; onClose: () => void }) {
  const save = useSaveTemplate()
  const [name, setName] = useState(template?.name ?? '')
  const [questions, setQuestions] = useState<string[]>(template?.questions ?? [''])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const submit = () => {
    const qs = questions.map((q) => q.trim()).filter(Boolean)
    const next: Record<string, string> = {}
    if (!name.trim()) next.name = 'Give the template a name.'
    if (!qs.length) next.questions = 'Add at least one question.'
    setErrors(next)
    if (Object.keys(next).length) return
    save.mutate(
      { id: template?.id, version: template?.version, name: name.trim(), questions: qs },
      { onSuccess: () => (toast.success('Template saved'), onDone()), onError: (e) => setErrors(fieldErrors(e)) },
    )
  }
  return (
    <Shell title={template ? 'Edit template' : 'New template'} description="Up to 20 questions. Keep each one short enough to answer in a few lines." onClose={onClose}>
      <form noValidate className="grid gap-4" onSubmit={(e) => (e.preventDefault(), submit())}>
        <FormField label="Name" error={errors.name}>
          <Input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
        </FormField>
        <fieldset className="grid gap-2">
          <legend className="mb-1 font-bold">Questions</legend>
          {questions.map((q, i) => (
            <div key={i} className="flex items-center gap-2">
              <Input aria-label={`Question ${i + 1}`} value={q} maxLength={300} onChange={(e) => setQuestions(questions.map((x, j) => (j === i ? e.target.value : x)))} />
              <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove question ${i + 1}`} disabled={questions.length === 1} onClick={() => setQuestions(questions.filter((_, j) => j !== i))}>
                <Trash2 aria-hidden />
              </Button>
            </div>
          ))}
          <FormError message={errors.questions} />
          {questions.length < 20 ? (
            <Button type="button" variant="outline" className="justify-self-start" onClick={() => setQuestions([...questions, ''])}>
              <Plus aria-hidden /> Add question
            </Button>
          ) : null}
        </fieldset>
        <FormError message={errors.form} />
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onDone}>
            Back
          </Button>
          <Button type="submit" disabled={save.isPending}>
            {save.isPending ? 'Saving…' : 'Save template'}
          </Button>
        </DialogFooter>
      </form>
    </Shell>
  )
}

/* ---------------------------------------------------------------- tags */

export function ManageTagsDialog({ onClose }: { onClose: () => void }) {
  const list = useTags()
  const remove = useDeleteTag()
  return (
    <Shell title="Tags" description="Deleting a tag removes it from every entry and note. The entries and notes stay." onClose={onClose}>
      {list.isPending ? (
        <LoadingState label="Loading tags" rows={2} />
      ) : list.error ? (
        <ErrorState title="Tags didn't load" error={list.error} onRetry={() => void list.refetch()} />
      ) : list.data.length === 0 ? (
        <p className="text-muted-foreground">No tags yet. Add tags while you write.</p>
      ) : (
        <ul className="divide-y rounded-xl border">
          {list.data.map((t) => (
            <li key={t.id} className="flex items-center gap-2 p-3">
              <span className="min-w-0 flex-1">
                <span className="block font-bold break-words">#{t.name}</span>
                <span className="tabular text-sm text-muted-foreground">
                  {t.entry_count} {t.entry_count === 1 ? 'entry' : 'entries'} · {t.note_count} {t.note_count === 1 ? 'note' : 'notes'}
                </span>
              </span>
              <ConfirmDelete what="tag" disabled={remove.isPending} onConfirm={() => remove.mutate(t.id, { onSuccess: () => toast('Tag deleted'), onError: (e) => toast.error(errorMessage(e)) })} />
            </li>
          ))}
        </ul>
      )}
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Close
        </Button>
      </DialogFooter>
    </Shell>
  )
}
