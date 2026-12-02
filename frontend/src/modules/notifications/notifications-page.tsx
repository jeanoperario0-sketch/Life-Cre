import { useState } from 'react'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { PageHeader } from '@/components/shared/page-header'
import { EmptyState, ErrorState, LoadingState, errorMessage } from '@/components/shared/states'
import { useMember } from '@/app/guards'
import { formatTime } from '@/lib/format'
import { cn } from '@/lib/utils'
import { notificationText, useMarkAllRead, useNotifications, type InboxFilter } from './api'

export function NotificationsPage() {
  const [filter, setFilter] = useState<InboxFilter>('all')
  const markAll = useMarkAllRead()

  return (
    <>
      <PageHeader
        title="Notifications"
        actions={
          <Button
            variant="outline"
            disabled={markAll.isPending}
            onClick={() =>
              markAll.mutate(undefined, {
                onSuccess: () => toast.success('All notifications marked as read'),
                onError: (error) => toast.error(errorMessage(error)),
              })
            }
          >
            {markAll.isPending ? 'Marking…' : 'Mark all as read'}
          </Button>
        }
      />
      <Tabs value={filter} onValueChange={(v) => setFilter(v as InboxFilter)}>
        <TabsList aria-label="Show notifications">
          <TabsTrigger value="all">All</TabsTrigger>
          <TabsTrigger value="unread">Unread</TabsTrigger>
        </TabsList>
        <TabsContent value="all" className="mt-4">
          {filter === 'all' ? <Inbox filter="all" /> : null}
        </TabsContent>
        <TabsContent value="unread" className="mt-4">
          {filter === 'unread' ? <Inbox filter="unread" /> : null}
        </TabsContent>
      </Tabs>
    </>
  )
}

function Inbox({ filter }: { filter: InboxFilter }) {
  const me = useMember()
  const query = useNotifications(filter)

  if (query.isPending) return <LoadingState label="Loading notifications" />
  if (query.error) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />
  const items = query.data.pages.flatMap((p) => p.data)
  if (items.length === 0) {
    return <EmptyState title={filter === 'unread' ? 'No unread notifications' : 'No notifications yet'} description="Reminders and account notices appear here." />
  }

  return (
    <div className="space-y-4">
      <ul className="divide-y overflow-hidden rounded-xl bg-card shadow-raised">
        {items.map((n) => {
          const text = notificationText(n.message_key)
          const unread = n.read_at === null
          const body = (
            <>
              <span aria-hidden className={cn('mt-2 size-2 shrink-0 rounded-full', unread ? 'bg-sun' : 'bg-transparent')} />
              <span className="min-w-0 flex-1">
                <span className={cn('block', unread && 'font-bold')}>{text}</span>
                <span className="tabular text-sm text-muted-foreground">
                  <time dateTime={n.created_at}>{formatTime(n.created_at, me.time_zone, me.locale)}</time>
                  {unread ? ' · Unread' : ''}
                </span>
              </span>
            </>
          )
          return (
            <li key={n.id}>
              {n.data.link && n.data.link.startsWith('/') && !n.data.link.startsWith('//') ? (
                <Link to={n.data.link} className="flex gap-3 px-4 py-3 hover:bg-accent">
                  {body}
                </Link>
              ) : (
                <div className="flex gap-3 px-4 py-3">{body}</div>
              )}
            </li>
          )
        })}
      </ul>
      {query.hasNextPage ? (
        <Button variant="outline" onClick={() => void query.fetchNextPage()} disabled={query.isFetchingNextPage}>
          {query.isFetchingNextPage ? 'Loading…' : 'Load older notifications'}
        </Button>
      ) : null}
    </div>
  )
}
