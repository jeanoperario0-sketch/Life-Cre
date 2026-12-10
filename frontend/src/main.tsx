import '@/app/zod-config'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, RouterProvider } from 'react-router'
import './index.css'
import { AppProviders } from '@/app/providers'
import { routes } from '@/app/router'
import { setLocalClient, startLocalClient } from '@/local/client'
import { localTransport } from '@/local/transport'
import { registerPwa } from '@/pwa/pwa'
import { setApiTransport } from '@/services/api-client'

const client = startLocalClient()
setLocalClient(client)
setApiTransport(localTransport(client))

// The app may be served under a sub-path ("/life-os-app/"); React Router wants it without the trailing slash.
const router = createBrowserRouter(routes, { basename: import.meta.env.BASE_URL.replace(/\/$/, '') || '/' })
registerPwa()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppProviders>
      <RouterProvider router={router} />
    </AppProviders>
  </StrictMode>,
)
