import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { BookHeart, ChevronDown, Images, NotebookPen, PenLine, Search, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { JournalTabs } from '@/components/shared/journal-tabs'
import { PageHeader } from '@/components/shared/page-header'
import { EmptyState, ErrorState, LoadingState } from '@/components/shared/states'
import { useMember } from '@/app/guards'
import { formatLocalDate, formatTime } from '@/lib/format'
import { useDraft, useEntries, useEntrySearch, useTags, type EntryFilters, type EntrySummary, type EntryType } from './api'
import { ManageTagsDialog, TemplatesDialog } from './journal-dialogs'
import { TYPE_LABEL } from './labels'

/** Journal list (FR-JRN-003, 004; wireframe docs/ux/02-wireframes.md §5.1). */

export function JournalPage() {
  const me = useMember()
  const [params, setParams] = useSearchParams()
  const filters: EntryFilters = {
    type: (params.get('type') as EntryType | null) ?? '',
    tag_id: params.get('tag') ?? '',
    from: params.get('from') ?? '',
    to: params.get('to') ?? '',
  }
  const [typed, setTyped] = useState('')
  const [q, setQ] = useState('')
  useEffect(() => {
    const t = setTimeout(() => setQ(typed.trim()), 400)
    return () => clearTimeout(t)
  }, [typed])
  const searching = q.length >= 2
  const list = useEntries(filters)
  const search = useEntrySearch(q, filters)
  const source = searching ? search : list
  const tags = useTags()
  const draft = useDraft('new')
  const [dialog, setDialog] = useState<'templates' | 'tags' | null>(null)
  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }
  const entries = source.data?.pages.flatMap((p) => p.data) ?? []
  const filtered = !!(filters.type || filters.tag_id || filters.from || filters.to)
  const complete = searching ? (search.data?.pages.at(-1)?.meta.complete ?? true) : true

  return (
    <>
      <JournalTabs />
      <PageHeader title="Journal" description="Only you can read it. Entries are encrypted before they are stored." actions={<WriteMenu />} />

      {draft.data ? (
        <Link
          to="/journal/new"
          className="mb-6 flex items-center gap-3 rounded-xl border border-dashed border-plum/60 bg-card p-4 font-bold outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <PenLine aria-hidden className="size-5 text-plum" />
          <span>
            Continue your draft
            <span className="block text-sm font-normal text-muted-foreground">Saved {formatTime(draft.data.updated_at, me.time_zone, me.locale)}</span>
          </span>
        </Link>
      ) : null}

      <div role="search" className="mb-6 grid gap-3">
        <label className="relative block">
          <span className="sr-only">Search your journal</span>
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input type="search" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Search your journal" className="pl-9" />
        </label>
        <div className="grid grid-cols-2 items-end gap-2 text-sm sm:flex sm:flex-wrap">
          <Select label="Type" value={filters.type ?? ''} onChange={(v) => set('type', v)} options={[['', 'All types'], ...Object.entries(TYPE_LABEL)]} />
          <Select label="Tag" value={filters.tag_id ?? ''} onChange={(v) => set('tag', v)} options={[['', 'Any tag'], ...(tags.data ?? []).map((t) => [t.id, t.name] as [string, string])]} />
          <DateFilter label="From" value={filters.from ?? ''} onChange={(v) => set('from', v)} />
          <DateFilter label="To" value={filters.to ?? ''} onChange={(v) => set('to', v)} />
          {filtered ? (
            <Button variant="ghost" size="sm" onClick={() => setParams({}, { replace: true })}>
              Clear filters
            </Button>
          ) : null}
        </div>
      </div>

      {source.isPending && (!searching || search.fetchStatus !== 'idle') ? (
        <LoadingState label={searching ? 'Searching your journal' : 'Loading your journal'} rows={4} />
      ) : source.error ? (
        <ErrorState title={searching ? "Search didn't finish" : "Your journal didn't load"} error={source.error} onRetry={() => void source.refetch()} />
      ) : entries.length === 0 ? (
        searching ? (
          <p className="text-muted-foreground" role="status">
            No entries contain “{q}”{complete ? '.' : ' among the entries searched so far.'}
          </p>
        ) : filtered ? (
          <p className="text-muted-foreground">No entries match these filters.</p>
        ) : (
          <EmptyState
            icon={BookHeart}
            title="Your journal is empty"
            description="Write two lines about today."
            action={
              <Button asChild>
                <Link to="/journal/new">Write entry</Link>
              </Button>
            }
          />
        )
      ) : (
        <EntryList entries={entries} locale={me.locale} />
      )}

      {source.hasNextPage ? (
        <div className="mt-6 text-center">
          <Button variant="outline" disabled={source.isFetchingNextPage} onClick={() => void source.fetchNextPage()}>
            {searching ? (search.data?.pages.at(-1)?.meta.complete === false ? 'Search older entries' : 'Show more results') : 'Load older entries'}
          </Button>
        </div>
      ) : null}

      <div className="mt-10 flex flex-wrap gap-x-5 gap-y-2 border-t pt-4 text-sm">
        <button type="button" className="font-bold text-primary underline-offset-4 hover:underline" onClick={() => setDialog('templates')}>
          Reflection templates
        </button>
        <button type="button" className="font-bold text-primary underline-offset-4 hover:underline" onClick={() => setDialog('tags')}>
          Manage tags
        </button>
        <Link to="/support" className="ml-auto font-bold text-primary underline-offset-4 hover:underline">
          Need support? See resources
        </Link>
      </div>
      {dialog === 'templates' ? <TemplatesDialog onClose={() => setDialog(null)} /> : null}
      {dialog === 'tags' ? <ManageTagsDialog onClose={() => setDialog(null)} /> : null}
    </>
  )
}

function WriteMenu() {
  const navigate = useNavigate()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button>
          <PenLine aria-hidden /> Write <ChevronDown aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={() => navigate('/journal/new')}>
          <NotebookPen aria-hidden /> Free writing
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => navigate('/journal/new?type=reflection')}>
          <Sparkles aria-hidden /> Reflection
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => navigate('/journal/new?type=gratitude')}>
          <BookHeart aria-hidden /> Gratitude
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** Entries grouped under their date; each hangs off the plum margin rule of a notebook page. */
function EntryList({ entries, locale }: { entries: EntrySummary[]; locale: string }) {
  const days: [string, EntrySummary[]][] = []
  for (const e of entries) {
    const last = days.at(-1)
    if (last && last[0] === e.entry_date) last[1].push(e)
    else days.push([e.entry_date, [e]])
  }
  return (
    <ol className="space-y-6">
      {days.map(([date, items]) => (
        <li key={date}>
          <h2 className="tabular mb-2 font-mono text-sm text-muted-foreground">{formatLocalDate(date, locale)}</h2>
          <ul className="space-y-2 border-l-2 border-plum/70 pl-3">
            {items.map((e) => (
              <li key={e.id}>
                <Link
                  to={`/journal/${e.id}`}
                  className="block rounded-lg px-3 py-2 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <span className="block font-heading text-lg font-bold break-words">{e.title ?? TYPE_LABEL[e.entry_type]}</span>
                  {e.preview ? <span className="block break-words text-muted-foreground">{e.preview}</span> : null}
                  <span className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                    {e.title ? <span>{TYPE_LABEL[e.entry_type]}</span> : null}
                    {e.tags.map((t) => (
                      <span key={t.id} className="rounded-full bg-muted px-2 py-0.5 text-xs font-bold">
                        #{t.name}
                      </span>
                    ))}
                    {e.attachment_count ? (
                      <span className="inline-flex items-center gap-1">
                        <Images aria-hidden className="size-3.5" />
                        {e.attachment_count === 1 ? '1 image' : `${e.attachment_count} images`}
                      </span>
                    ) : null}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  )
}

function Select({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: (readonly [string, string])[] }) {
  return (
    <label className="grid gap-1">
      <span className="font-bold">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 w-full min-w-0 rounded-md border border-input bg-background px-2 outline-none sm:w-auto focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </label>
  )
}

function DateFilter({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="grid gap-1">
      <span className="font-bold">{label}</span>
      <input
        type="date"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 w-full min-w-0 rounded-md border border-input bg-background px-2 outline-none sm:w-auto focus-visible:ring-3 focus-visible:ring-ring/50"
      />
    </label>
  )
}
