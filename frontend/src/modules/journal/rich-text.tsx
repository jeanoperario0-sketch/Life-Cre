import { Fragment, type ReactNode } from 'react'
import { Bold, Italic, Link2, List } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { applyFormat } from './apply-format'

/**
 * rich_text_v1 (FR-JRN-001): a small Markdown subset — **bold**, *italic*, "- " lists, "1. " lists and
 * [links](https://…). Rendered as React elements only (never HTML strings), so stored text cannot inject markup.
 * Links are limited to http(s) and open without referrer.
 */
export function RichText({ text, className }: { text: string; className?: string }) {
  const blocks: ReactNode[] = []
  let list: { ordered: boolean; items: string[] } | null = null
  let para: string[] = []
  const flushPara = () => {
    if (para.length) blocks.push(<p key={`p${blocks.length}`}>{para.map((l, i) => <Fragment key={i}>{i > 0 ? <br /> : null}{inline(l)}</Fragment>)}</p>)
    para = []
  }
  const flushList = () => {
    if (list) {
      const items = list.items.map((it, i) => <li key={i}>{inline(it)}</li>)
      blocks.push(list.ordered ? <ol key={`l${blocks.length}`} className="list-decimal pl-6">{items}</ol> : <ul key={`l${blocks.length}`} className="list-disc pl-6">{items}</ul>)
    }
    list = null
  }
  for (const line of text.split(/\r?\n/)) {
    const bullet = /^\s*[-*+]\s+(.*)$/.exec(line)
    const numbered = /^\s*\d+[.)]\s+(.*)$/.exec(line)
    if (bullet || numbered) {
      flushPara()
      const ordered = !!numbered
      if (!list || list.ordered !== ordered) {
        flushList()
        list = { ordered, items: [] }
      }
      list.items.push((bullet ?? numbered)![1])
    } else if (line.trim() === '') {
      flushPara()
      flushList()
    } else {
      flushList()
      para.push(line)
    }
  }
  flushPara()
  flushList()
  return <div className={className ?? 'space-y-3 leading-relaxed break-words'}>{blocks}</div>
}

const TOKEN = /(\*\*[^*]+\*\*|\*[^*\s][^*]*\*|_[^_\s][^_]*_|\[[^\]]+\]\([^)\s]+\))/g

function inline(text: string): ReactNode[] {
  return text.split(TOKEN).map((part, i) => {
    if (/^\*\*[^*]+\*\*$/.test(part)) return <strong key={i}>{part.slice(2, -2)}</strong>
    if (/^(\*[^*]+\*|_[^_]+_)$/.test(part)) return <em key={i}>{part.slice(1, -1)}</em>
    const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(part)
    if (link) {
      return /^https?:\/\//i.test(link[2]) ? (
        <a key={i} href={link[2]} target="_blank" rel="noopener noreferrer nofollow" className="font-bold text-primary underline underline-offset-4">
          {link[1]}
        </a>
      ) : (
        link[1]
      )
    }
    return part
  })
}

export function FormatBar({ target, onChange }: { target: () => HTMLTextAreaElement | null; onChange: (value: string) => void }) {
  const run = (kind: 'bold' | 'italic' | 'list' | 'link') => {
    const el = target()
    if (!el) return
    const { value, caret } = applyFormat(el, kind)
    onChange(value)
    requestAnimationFrame(() => {
      el.focus()
      el.setSelectionRange(caret, caret)
    })
  }
  return (
    <div role="toolbar" aria-label="Formatting" className="flex gap-1">
      <Button type="button" variant="ghost" size="icon-sm" aria-label="Bold" onClick={() => run('bold')}>
        <Bold aria-hidden />
      </Button>
      <Button type="button" variant="ghost" size="icon-sm" aria-label="Italic" onClick={() => run('italic')}>
        <Italic aria-hidden />
      </Button>
      <Button type="button" variant="ghost" size="icon-sm" aria-label="List" onClick={() => run('list')}>
        <List aria-hidden />
      </Button>
      <Button type="button" variant="ghost" size="icon-sm" aria-label="Link" onClick={() => run('link')}>
        <Link2 aria-hidden />
      </Button>
    </div>
  )
}
