import { useState, type ReactNode } from 'react'
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query'
import { ThemeProvider } from 'next-themes'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { createQueryClient } from '@/services/query-client'

/**
 * Theme: light / dark / match device (FR-CORE-010). Stored in localStorage on this device only;
 * a theme name is not personal data. Syncing it to the account arrives with the preferences API (Phase 05).
 */
export function AppProviders({ children, queryClient }: { children: ReactNode; queryClient?: QueryClient }) {
  const [client] = useState(() => queryClient ?? createQueryClient())
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem storageKey="lifeos-theme" disableTransitionOnChange>
      <QueryClientProvider client={client}>
        <TooltipProvider delayDuration={300}>
          {children}
          {/* Above the phone bottom bar so a toast never covers navigation (--toast-bottom in index.css). */}
          <Toaster position="bottom-center" offset={{ bottom: 'var(--toast-bottom)' }} mobileOffset={{ bottom: 'var(--toast-bottom)' }} />
        </TooltipProvider>
      </QueryClientProvider>
    </ThemeProvider>
  )
}
