import { Navigate, type RouteObject } from 'react-router'
import { PublicLayout } from '@/app/layouts/public-layout'
import { RequireLockState, RequireUnlocked } from '@/app/guards'
import { LegalPage, NotFoundPage, SupportPage, WelcomePage } from '@/app/static-pages'
import { TodayPage } from '@/modules/dashboard/today-page'
import { useMe } from '@/modules/auth/api'
import { useLockStatus } from '@/modules/lock/api'
import { useWorkerState } from '@/local/client'
import { AppLayout } from '@/app/layouts/app-layout'

/**
 * Support is reachable locked or unlocked (FR-EMO-004): the app shell once unlocked, otherwise the public shell.
 */
function SupportRoute() {
  const ready = useWorkerState().kind === 'ready'
  const lock = useLockStatus(ready)
  const unlocked = ready && lock.data?.state === 'unlocked'
  const me = useMe(unlocked)
  if (ready && lock.isPending) return null
  if (unlocked && me.isPending) return null
  return unlocked && me.data ? <AppLayout me={me.data} /> : <PublicLayout />
}

/** Route-level code splitting (NFR-PERF-003): only Today and the shells load up front. */
const lockPages = () => import('@/modules/lock/pages')

export const routes: RouteObject[] = [
  { index: true, element: <Navigate to="/today" replace /> },
  {
    element: <PublicLayout />,
    children: [
      { path: 'welcome', element: <WelcomePage /> },
      { element: <RequireLockState state="no_pin" />, children: [{ path: 'setup', lazy: () => lockPages().then((m) => ({ Component: m.SetupPage })) }] },
      { element: <RequireLockState state="locked" />, children: [{ path: 'unlock', lazy: () => lockPages().then((m) => ({ Component: m.UnlockPage })) }] },
      // Erase: no lock guard, so a forgotten PIN can still reach it; the worker allows it locked.
      { path: 'erase', lazy: () => import('@/modules/settings/erase-page').then((m) => ({ Component: m.ErasePage })) },
      { path: 'legal/terms', element: <LegalPage title="Terms" /> },
      { path: 'legal/privacy', element: <LegalPage title="Privacy notice" /> },
    ],
  },
  { element: <SupportRoute />, children: [{ path: 'support', element: <SupportPage /> }] },
  {
    element: <RequireUnlocked />,
    children: [
      { path: 'today', element: <TodayPage /> },
      {
        path: 'self-care',
        lazy: () => import('@/modules/dashboard/self-care-page').then((m) => ({ Component: m.SelfCarePage })),
      },
      {
        path: 'habits',
        lazy: () => import('@/modules/habits/habits-page').then((m) => ({ Component: m.HabitsPage })),
      },
      // Plan (R2, UX-D4): Habits, Goals, Day, Calendar.
      { path: 'plan', element: <Navigate to="/plan/day" replace /> },
      { path: 'plan/day', lazy: () => import('@/modules/planner/day-page').then((m) => ({ Component: m.PlannerDayPage })) },
      { path: 'plan/calendar', lazy: () => import('@/modules/planner/calendar-page').then((m) => ({ Component: m.CalendarPage })) },
      { path: 'plan/goals', lazy: () => import('@/modules/goals/goals-page').then((m) => ({ Component: m.GoalsPage })) },
      { path: 'plan/goals/:id', lazy: () => import('@/modules/goals/goal-page').then((m) => ({ Component: m.GoalPage })) },
      // Journal (Phase 09): entries, notes, growth (docs/ux/01-navigation-and-journeys.md §1).
      { path: 'journal', lazy: () => import('@/modules/journal/journal-page').then((m) => ({ Component: m.JournalPage })) },
      { path: 'journal/notes', lazy: () => import('@/modules/journal/notes-page').then((m) => ({ Component: m.NotesPage })) },
      { path: 'journal/growth', lazy: () => import('@/modules/personal-development/growth-page').then((m) => ({ Component: m.GrowthPage })) },
      { path: 'journal/new', lazy: () => import('@/modules/journal/entry-page').then((m) => ({ Component: m.EntryPage })) },
      { path: 'journal/:id', lazy: () => import('@/modules/journal/entry-page').then((m) => ({ Component: m.EntryPage })) },
      { path: 'money', lazy: () => import('@/modules/finance/money-page').then((m) => ({ Component: m.MoneyPage })) },
      { path: 'money/income', lazy: () => import('@/modules/finance/money-page').then((m) => ({ Component: m.IncomePage })) },
      { path: 'money/budgets', lazy: () => import('@/modules/finance/budgets-page').then((m) => ({ Component: m.BudgetsPage })) },
      { path: 'money/savings', lazy: () => import('@/modules/finance/savings-page').then((m) => ({ Component: m.SavingsPage })) },
      { path: 'money/categories', lazy: () => import('@/modules/finance/categories-page').then((m) => ({ Component: m.CategoriesPage })) },
      {
        path: 'notifications',
        lazy: () => import('@/modules/notifications/notifications-page').then((m) => ({ Component: m.NotificationsPage })),
      },
      // Phase 11: Insights (FR-RPT-001), Settings → Notifications (FR-NOT-003), Security (PIN, auto-lock), Backup and data, App (install, updates, version). Other settings sections are not built yet.
      { path: 'insights', lazy: () => import('@/modules/reports/insights-page').then((m) => ({ Component: m.InsightsPage })) },
      { path: 'settings', lazy: () => import('@/modules/notifications/settings-page').then((m) => ({ Component: m.SettingsIndexPage })) },
      {
        path: 'settings/security',
        lazy: () => import('@/modules/lock/security-page').then((m) => ({ Component: m.SecuritySettingsPage })),
      },
      {
        path: 'settings/backup',
        lazy: () => import('@/modules/settings/backup-page').then((m) => ({ Component: m.BackupSettingsPage })),
      },
      { path: 'settings/app', lazy: () => import('@/modules/settings/app-page').then((m) => ({ Component: m.AppSettingsPage })) },
      {
        path: 'settings/notifications',
        lazy: () => import('@/modules/notifications/settings-page').then((m) => ({ Component: m.NotificationSettingsPage })),
      },
      { path: 'settings/*', lazy: () => import('@/modules/notifications/settings-page').then((m) => ({ Component: m.SettingsSectionUnavailable })) },
      ...(import.meta.env.DEV
        ? [{ path: 'design-system', lazy: () => import('@/app/design-system-page').then((m) => ({ Component: m.DesignSystemPage })) }]
        : []),
    ],
  },
  { path: '*', element: <NotFoundPage /> },
]
