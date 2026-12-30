import React, { lazy, Suspense } from 'react'
import ReactDOM from 'react-dom/client'
import './index.css'
import { PublicWebsite } from './website/PublicWebsite'
import { AboutPage } from './website/AboutPage'
import { FacilitiesPage } from './website/FacilitiesPage'
import { CareersPage } from './website/CareersPage'
import { HomeCarePage } from './website/HomeCarePage'
import { AppOverview } from './website/AppOverview'
import { isPublicNotFound, isRootSignInCallback, renderSeoHead, resolveSeoPage, siteOrigin } from './website/seo'
import { PublicNotFound } from './website/PublicNotFound'
import { LegalPage } from './website/LegalPage'
import { AppErrorBoundary } from './AppResilience'
import { initializePwaInstall } from './lib/pwa-install'

const WorkspaceEntry = lazy(() => import('./WorkspaceEntry'))
const AgencyDemo = lazy(() => import('./AgencyDemo').then(module => ({ default: module.AgencyDemo })))
const GustoCallback = lazy(() => import('./GustoCallback').then(module => ({ default: module.GustoCallback })))

function RouteLoading() {
  return <main className="grid min-h-dvh place-items-center bg-[#F8F6F1] px-5 text-navy">
    <p role="status" className="rounded-xl border border-[#ded8c8] bg-white px-5 py-4 text-sm font-semibold">Loading Orellis workspace…</p>
  </main>
}

initializePwaInstall()

if (/^\/website\/sms-consent\/?$/.test(window.location.pathname)) {
  window.history.replaceState(window.history.state, '', '/website/privacy')
}
const { pathname, search, hash } = window.location
// Existing email sign-in links can return to the root with a Supabase callback.
const hasSignInCallback = isRootSignInCallback(pathname, search, hash)
const isPublicHome = (pathname === '/' && !hasSignInCallback) || /^\/website\/?$/.test(pathname)
// Keep fallback documents and sign-in callbacks aligned with the actual URL.
// Never lift an inherited noindex directive or opt in on a preview origin.
const canIndex = window.location.origin === siteOrigin
  && document.querySelector('meta[data-orellis-seo][name="robots"]')?.getAttribute('content') === 'index, follow'
document.head.querySelectorAll('[data-orellis-seo]').forEach(tag => tag.remove())
document.head.insertAdjacentHTML('beforeend', renderSeoHead(resolveSeoPage(pathname, search, hash), canIndex))

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AppErrorBoundary>
      <Suspense fallback={<RouteLoading />}>
        {isPublicNotFound(pathname) ? <PublicNotFound /> : window.location.pathname === '/gusto/callback' ? <GustoCallback /> : /^\/website\/privacy\/?$/.test(window.location.pathname) ? <LegalPage kind="privacy" /> : /^\/website\/terms\/?$/.test(window.location.pathname) ? <LegalPage kind="terms" /> : /^\/website\/about\/?$/.test(window.location.pathname) ? <AboutPage /> : /^\/website\/facilities\/?$/.test(pathname) ? <FacilitiesPage /> : /^\/website\/careers\/?$/.test(pathname) ? <CareersPage /> : /^\/website\/home-care\/?$/.test(pathname) ? <HomeCarePage /> : /^\/website\/app\/?$/.test(pathname) ? <AppOverview /> : isPublicHome ? <PublicWebsite /> : /^\/agencies\/demo\/?$/.test(pathname) ? <AgencyDemo /> : <WorkspaceEntry />}
      </Suspense>
    </AppErrorBoundary>
  </React.StrictMode>,
)
