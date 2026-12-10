import { useEffect, useRef, useState } from 'react'
import { Link, Outlet, matchPath, useLocation } from 'react-router'
import { Bell, ChartLine, LifeBuoy, Lock, Monitor, Moon, Settings, Sun } from 'lucide-react'
import { useTheme } from 'next-themes'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { BrandMark, BrandName, OfflineBanner, SkipLink, UpdateBanner } from '@/components/shared/chrome'
import { AndroidAppMenuItem } from '@/pwa/android'
import { InstallMenuItem, InstallStepsDialog } from '@/pwa/install'
import { cn } from '@/lib/utils'
import type { Me } from '@/modules/auth/api'
import { useLockNow, useLockStatus } from '@/modules/lock/api'
import { AutoLock } from '@/modules/lock/auto-lock'
import { useUnreadCount } from '@/modules/notifications/api'
import { visibleNav, type NavItem } from '@/app/navigation'
import { MemberContext } from '@/app/member-context'

/**
 * Unlocked shell (docs/ux/01-navigation-and-journeys.md §2.2):
 * ≥1024 px left rail with labels; 640–1023 px icon rail with tooltips; <640 px bottom bar.
 */
export function AppLayout({ me }: { me: Me }) {
  const items = visibleNav(me.visible_modules)
  const location = useLocation()
  const mainRef = useRef<HTMLElement>(null)
  const firstRender = useRef(true)
  const autoLockMinutes = useLockStatus().data?.auto_lock_minutes ?? 5

  // Move focus to the new page heading after client-side navigation (not on first load).
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false
      return
    }
    const heading = mainRef.current?.querySelector<HTMLElement>('#page-title')
    heading?.focus()
  }, [location.pathname])

  return (
    <MemberContext.Provider value={me}>
      <div className="min-h-dvh sm:grid sm:grid-cols-[4.5rem_1fr] lg:grid-cols-[15rem_1fr]">
        <SkipLink />
        <AutoLock minutes={autoLockMinutes} />

        {/* One navigation landmark: bottom bar below 640 px, icon rail 640–1023 px, labelled rail from 1024 px. */}
        <nav
          aria-label="Main"
          className="fixed inset-x-0 bottom-0 z-30 border-t bg-background sm:sticky sm:top-0 sm:row-span-2 sm:flex sm:h-dvh sm:flex-col sm:gap-6 sm:border-t-0 sm:border-r sm:border-sidebar-border sm:bg-sidebar sm:px-3 sm:py-6 lg:px-4"
        >
          <Link to="/today" className="hidden items-center rounded-lg px-1.5 sm:flex lg:px-2" aria-label="Life OS, go to Today">
            <BrandName className="hidden lg:flex" />
            <BrandMark className="lg:hidden" />
          </Link>
          <ul className="flex justify-between px-1 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] sm:flex-col sm:justify-start sm:gap-1 sm:p-0">
            {items.map((item) => (
              <li key={item.to} className={cn('flex-1 sm:flex-none', item.wideOnly && 'hidden sm:block')}>
                <PrimaryNavLink item={item} />
              </li>
            ))}
          </ul>
          <p className="mt-auto hidden px-2 text-xs text-muted-foreground lg:block">
            Personal tracking tool. Not medical care.{' '}
            <Link to="/support" className="underline underline-offset-2 hover:text-foreground">
              Get support
            </Link>
          </p>
        </nav>

        <div className="flex min-w-0 flex-col">
          <OfflineBanner />
          <UpdateBanner />
          <header className="sticky top-0 z-20 flex items-center justify-between gap-3 bg-background/90 px-4 py-3 backdrop-blur sm:justify-end sm:px-8">
            <Link to="/today" className="rounded-lg sm:hidden" aria-label="Life OS, go to Today">
              <BrandName className="text-lg" />
            </Link>
            <div className="flex items-center gap-1">
              <NotificationsButton />
              <AccountMenu me={me} />
            </div>
          </header>

          <main
            id="main"
            ref={mainRef}
            tabIndex={-1}
            className="mx-auto w-full max-w-6xl flex-1 px-4 pt-2 pb-28 outline-none sm:px-8 sm:pb-16"
          >
            <Outlet />
          </main>
        </div>

      </div>
    </MemberContext.Provider>
  )
}

/**
 * Plain Link with a precomputed string className. NavLink's function className must not be
 * wrapped in a Radix Slot (TooltipTrigger asChild): Slot concatenates className as a string
 * and would render the function source as classes.
 */
function PrimaryNavLink({ item }: { item: NavItem }) {
  const { pathname } = useLocation()
  const isActive = [item.to, ...(item.also ?? [])].some((path) => matchPath({ path, end: false }, pathname) !== null)
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Link
          to={item.to}
          aria-current={isActive ? 'page' : undefined}
          className={cn(
            'flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-xl text-[0.7rem] text-muted-foreground transition-colors hover:text-foreground',
            'sm:min-h-11 sm:flex-row sm:px-3 sm:text-base sm:hover:bg-sidebar-accent lg:justify-start lg:gap-3',
            isActive && 'font-bold text-foreground sm:bg-sidebar-accent sm:shadow-raised',
          )}
        >
          <span className={cn('rounded-full px-4 py-1 sm:p-0', isActive && 'bg-card shadow-raised sm:bg-transparent sm:shadow-none')}>
            <item.icon aria-hidden className="size-5 shrink-0" />
          </span>
          <span className="sm:sr-only lg:not-sr-only">{item.label}</span>
        </Link>
      </TooltipTrigger>
      <TooltipContent side="right" className="hidden sm:block lg:hidden">
        {item.label}
      </TooltipContent>
    </Tooltip>
  )
}

function NotificationsButton() {
  const { data: count } = useUnreadCount()
  const label = count ? `Notifications, ${count} unread` : 'Notifications'
  return (
    <Button asChild variant="ghost" size="icon" className="relative">
      <Link to="/notifications" aria-label={label}>
        <Bell aria-hidden className="size-5" />
        {count ? (
          <span
            aria-hidden
            className="tabular absolute top-1 right-1 grid min-w-4 place-items-center rounded-full bg-primary px-1 text-[0.65rem] leading-4 text-primary-foreground"
          >
            {count > 99 ? '99+' : count}
          </span>
        ) : null}
      </Link>
    </Button>
  )
}

function AccountMenu({ me }: { me: Me }) {
  const { theme, setTheme } = useTheme()
  const lockNow = useLockNow()
  const [installSteps, setInstallSteps] = useState(false)

  const initial = me.display_name.trim().charAt(0).toUpperCase() || '?'

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={`Account menu for ${me.display_name}`}>
          <span aria-hidden className="grid size-8 place-items-center rounded-full bg-primary font-heading font-bold text-primary-foreground">
            {initial}
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel className="font-normal">
          <span className="block font-bold">{me.display_name}</span>
          {me.email ? <span className="block truncate text-xs text-muted-foreground">{me.email}</span> : null}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuItem asChild className="sm:hidden">
            <Link to="/insights">
              <ChartLine aria-hidden />
              Insights
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link to="/settings">
              <Settings aria-hidden />
              Settings
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link to="/support">
              <LifeBuoy aria-hidden />
              Get support
            </Link>
          </DropdownMenuItem>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              <Monitor aria-hidden />
              Theme
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              <DropdownMenuRadioGroup value={theme ?? 'system'} onValueChange={setTheme}>
                <DropdownMenuRadioItem value="light">
                  <Sun aria-hidden /> Light
                </DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="dark">
                  <Moon aria-hidden /> Dark
                </DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="system">
                  <Monitor aria-hidden /> Match device
                </DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          <InstallMenuItem onShowSteps={() => setInstallSteps(true)} />
          <AndroidAppMenuItem />
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void lockNow()}>
          <Lock aria-hidden />
          Lock
        </DropdownMenuItem>
      </DropdownMenuContent>
      <InstallStepsDialog open={installSteps} onOpenChange={setInstallSteps} />
    </DropdownMenu>
  )
}
