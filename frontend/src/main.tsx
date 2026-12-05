import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, RouterProvider } from 'react-router'
import './index.css'
import { AppProviders } from '@/app/providers'
import { routes } from '@/app/router'
import { NotConnectedScreen, isUnconnectedAppBuild } from '@/pwa/not-connected'
import { registerPwa } from '@/pwa/pwa'

const router = createBrowserRouter(routes)
registerPwa()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {isUnconnectedAppBuild() ? (
      <NotConnectedScreen />
    ) : (
      <AppProviders>
        <RouterProvider router={router} />
      </AppProviders>
    )}
  </StrictMode>,
)
