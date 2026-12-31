export type InstallPrompt = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' | string }>;
};

type InstallState = { prompt: InstallPrompt | null; installed: boolean };
const listeners = new Set<(state: InstallState) => void>();
let initialized = false;
let deferredPrompt: InstallPrompt | null = null;
let installed = false;

export function isStandaloneWebApp() {
  // iOS Home Screen apps can report standalone through Navigator rather than
  // the display-mode query. Do not use appinstalled: that also fires in tabs.
  return window.matchMedia('(display-mode: standalone)').matches ||
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
}

function detectInstalled() {
  return document.documentElement.dataset.orellisNative === 'true' || isStandaloneWebApp();
}

export function isAppleMobile() {
  return /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
}

export function isSafariBrowser() {
  return /Safari/i.test(navigator.userAgent) && !/CriOS|FxiOS|EdgiOS|OPiOS/i.test(navigator.userAgent);
}

function publish() {
  const state = { prompt: deferredPrompt, installed };
  listeners.forEach(listener => listener(state));
}

export function initializePwaInstall() {
  if (initialized) return;
  initialized = true;
  installed = detectInstalled();
  if (document.documentElement.dataset.orellisNative === 'true') return;
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    deferredPrompt = event as InstallPrompt;
    publish();
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    installed = true;
    publish();
  });
  if ('serviceWorker' in navigator && window.isSecureContext) {
    void navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {
      // Embedded previews may disallow service workers; published-browser instructions remain available.
    });
  }
}

export function getPwaInstallState(): InstallState {
  return { prompt: deferredPrompt, installed: installed || detectInstalled() };
}

export function subscribePwaInstall(listener: (state: InstallState) => void) {
  listeners.add(listener);
  listener(getPwaInstallState());
  return () => { listeners.delete(listener); };
}

export function clearPwaInstallPrompt() {
  deferredPrompt = null;
  publish();
}
