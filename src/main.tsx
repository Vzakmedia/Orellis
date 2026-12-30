import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'
import { BackendProvider } from './lib/backend'
import { AgencyDemo } from './AgencyDemo'
import { PublicWebsite } from './website/PublicWebsite'
import { AboutPage } from './website/AboutPage'
import { FacilitiesPage } from './website/FacilitiesPage'
import { CareersPage } from './website/CareersPage'
import { HomeCarePage } from './website/HomeCarePage'
import { LegalPage } from './website/LegalPage'
import { AppErrorBoundary } from './AppResilience'
import { initializePwaInstall } from './lib/pwa-install'
import { GustoCallback } from './GustoCallback'

initializePwaInstall()

if (/^\/website\/sms-consent\/?$/.test(window.location.pathname)) {
  window.history.replaceState(window.history.state, '', '/website/privacy')
}
const { pathname, search, hash } = window.location
// Existing email sign-in links can return to the root with a Supabase callback.
const callbackTokens = new URLSearchParams(hash.slice(1))
const hasSignInCallback = new URLSearchParams(search).has('code')
  || (callbackTokens.has('access_token') && callbackTokens.has('refresh_token'))
const isPublicHome = (pathname === '/' && !hasSignInCallback) || /^\/website\/?$/.test(pathname)

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AppErrorBoundary>
    {window.location.pathname === '/gusto/callback' ? <GustoCallback /> : /^\/website\/privacy\/?$/.test(window.location.pathname) ? <LegalPage kind="privacy" /> : /^\/website\/terms\/?$/.test(window.location.pathname) ? <LegalPage kind="terms" /> : /^\/website\/about\/?$/.test(window.location.pathname) ? <AboutPage /> : /^\/website\/facilities\/?$/.test(pathname) ? <FacilitiesPage /> : /^\/website\/careers\/?$/.test(pathname) ? <CareersPage /> : /^\/website\/home-care\/?$/.test(pathname) ? <HomeCarePage /> : isPublicHome ? <PublicWebsite /> : window.location.pathname === '/agencies/demo' ? <AgencyDemo /> : <BackendProvider><App /></BackendProvider>}
    </AppErrorBoundary>
  </React.StrictMode>,
)
