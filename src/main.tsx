import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'
import { BackendProvider } from './lib/backend'
import { AgencyDemo } from './AgencyDemo'
import { PublicWebsite } from './website/PublicWebsite'
import { AboutPage } from './website/AboutPage'
import { LegalPage } from './website/LegalPage'
import { SmsConsentPage } from './website/SmsConsentPage'
import { AppErrorBoundary } from './AppResilience'
import { initializePwaInstall } from './lib/pwa-install'
import { GustoCallback } from './GustoCallback'

initializePwaInstall()

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AppErrorBoundary>
    {window.location.pathname === '/gusto/callback' ? <GustoCallback /> : /^\/website\/sms-consent\/?$/.test(window.location.pathname) ? <SmsConsentPage /> : /^\/website\/privacy\/?$/.test(window.location.pathname) ? <LegalPage kind="privacy" /> : /^\/website\/terms\/?$/.test(window.location.pathname) ? <LegalPage kind="terms" /> : /^\/website\/about\/?$/.test(window.location.pathname) ? <AboutPage /> : /^\/website\/?$/.test(window.location.pathname) ? <PublicWebsite /> : window.location.pathname === '/agencies/demo' ? <AgencyDemo /> : <BackendProvider><App /></BackendProvider>}
    </AppErrorBoundary>
  </React.StrictMode>,
)
