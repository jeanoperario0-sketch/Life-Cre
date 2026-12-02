import { Navigate, type RouteObject } from 'react-router'
import { PublicLayout } from '@/app/layouts/public-layout'
import { RequireGuest, RequireMember, RequireUnverified } from '@/app/guards'
import {
  LegalPage,
  NotFoundPage,
  SupportPage,
  WelcomePage,
} from '@/app/static-pages'
import { TodayPage } from '@/modules/dashboard/today-page'
import { useMe } from '@/modules/auth/api'
import { AppLayout } from '@/app/layouts/app-layout'

/** Route-level code splitting (NFR-PERF-003): only Today and the shells load up front. */
const auth = () => import('@/modules/auth/pages')
const lazyAuth = (name: 'SignInPage' | 'TwoFactorPage' | 'RegisterPage' | 'ForgotPasswordPage' | 'ResetPasswordPage' | 'VerifyEmailPage') => ({
  lazy: () => auth().then((m) => ({ Component: m[name] })),
})

/** Support is reachable signed in or out (FR-EMO-004); pick the matching shell. */
function SupportRoute() {
  const { data: me, isPending } = useMe()
  if (isPending) return null
  return me?.email_verified ? <AppLayout me={me} /> : <PublicLayout />
}

export const routes: RouteObject[] = [
  { index: true, element: <Navigate to="/today" replace /> },
  {
    element: <PublicLayout />,
    children: [
      {
        element: <RequireGuest />,
        children: [
          { path: 'welcome', element: <WelcomePage /> },
          { path: 'sign-in', ...lazyAuth('SignInPage') },
          { path: 'two-factor', ...lazyAuth('TwoFactorPage') },
          { path: 'register', ...lazyAuth('RegisterPage') },
          { path: 'forgot-password', ...lazyAuth('ForgotPasswordPage') },
          { path: 'reset-password', ...lazyAuth('ResetPasswordPage') },
        ],
      },
      { element: <RequireUnverified />, children: [{ path: 'verify-email', ...lazyAuth('VerifyEmailPage') }] },
      { path: 'legal/terms', element: <LegalPage title="Terms" /> },
      { path: 'legal/privacy', element: <LegalPage title="Privacy notice" /> },
    ],
  },
  { element: <SupportRoute />, children: [{ path: 'support', element: <SupportPage /> }] },
  {
    element: <RequireMember />,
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
      // Phase 11: Insights (FR-RPT-001) and Settings → Notifications (FR-NOT-003). Other settings sections are not built yet.
      { path: 'insights', lazy: () => import('@/modules/reports/insights-page').then((m) => ({ Component: m.InsightsPage })) },
      { path: 'settings', lazy: () => import('@/modules/notifications/settings-page').then((m) => ({ Component: m.SettingsIndexPage })) },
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
