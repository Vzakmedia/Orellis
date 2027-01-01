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
import { initializePwaInstall, isStandaloneWebApp } from './lib/pwa-install'
import { AnimatedBrandMark } from './BrandMark'
import { isWorkspaceLaunch, mobileLaunchHold, mobileLaunchLayout, mobileLaunchMessage, mobileLaunchName, mobileLaunchStatus } from './mobile-launch'

const nativeApp = import.meta.env.MODE === 'mobile'
const standaloneApp = !nativeApp && isStandaloneWebApp()
const installedWorkspaceLaunch = standaloneApp && isWorkspaceLaunch(location.pathname, location.search, location.hash)
const brandedLaunch = nativeApp || installedWorkspaceLaunch
const WorkspaceEntry = brandedLaunch ? lazy(async () => {
  const entry = import('./WorkspaceEntry')
  if (isWorkspaceLaunch(pathname, search, hash) && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    // Let the first animated screen paint while the workspace chunk loads.
    const [ready] = await Promise.all([entry, new Promise(resolve => window.setTimeout(resolve, mobileLaunchHold))])
    return ready
  }
  return entry
}) : lazy(() => import('./WorkspaceEntry'))
const AgencyDemo = lazy(() => import('./AgencyDemo').then(module => ({ default: module.AgencyDemo })))
const GustoCallback = lazy(() => import('./GustoCallback').then(module => ({ default: module.GustoCallback })))

function RouteLoading() {
  if (brandedLaunch) return <main className={mobileLaunchLayout} {...(nativeApp ? { 'data-native-launch': 'animated' } : { 'data-installed-launch': 'animated' })}>
    <div className="w-full max-w-sm">
      <div className="mb-5 flex justify-center"><AnimatedBrandMark size={160} /></div>
      <p className={mobileLaunchName}>Orellis Care Partners</p>
      <p role="status" className={mobileLaunchStatus}>{mobileLaunchMessage}</p>
    </div>
  </main>
  return <main className="grid min-h-dvh place-items-center bg-[#F8F6F1] px-5 text-navy">
    <p role="status" className="rounded-xl border border-[#ded8c8] bg-white px-5 py-4 text-sm font-semibold">Loading Orellis workspace…</p>
  </main>
}

if (nativeApp) document.documentElement.dataset.orellisNative = 'true'
initializePwaInstall()

// Stale in-app URLs must not render public pages inside an installed workspace.
// Preserve root email authentication callbacks and all other workspace routes.
if ((nativeApp || standaloneApp) && (
  /^\/website(?:\/|$)/i.test(location.pathname) ||
  (location.pathname === '/' && !isRootSignInCallback(location.pathname, location.search, location.hash))
)) {
  window.history.replaceState(window.history.state, '', '/workspace')
} else if (/^\/website\/sms-consent\/?$/.test(window.location.pathname)) {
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
