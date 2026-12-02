import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

/**
 * One h1 per page (wireframes §7). `id="page-title"` lets the layout move focus here
 * after client-side navigation so screen-reader users hear the new page.
 */
export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  className,
}: {
  eyebrow?: ReactNode
  title: string
  description?: ReactNode
  actions?: ReactNode
  className?: string
}) {
  return (
    <header className={cn('mb-6 flex flex-wrap items-end justify-between gap-4', className)}>
      <div className="min-w-0 space-y-1.5">
        {eyebrow ? <p className="tabular text-sm text-muted-foreground">{eyebrow}</p> : null}
        <h1
          id="page-title"
          tabIndex={-1}
          className="font-heading text-[clamp(2rem,4.4vw,3.25rem)] leading-none font-extrabold tracking-[-0.035em] outline-none"
        >
          {title}
        </h1>
        {description ? <p className="max-w-prose text-muted-foreground">{description}</p> : null}
      </div>
      {actions ? <div className="flex items-center gap-2">{actions}</div> : null}
    </header>
  )
}
