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

const router = createBrowserRouter(routes)
registerPwa()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppProviders>
      <RouterProvider router={router} />
    </AppProviders>
  </StrictMode>,
)
