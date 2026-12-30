import { useEffect, useId, useRef, useState } from 'react';
import { AppIcon } from './AppIcon';
import { clearPwaInstallPrompt, getPwaInstallState, isAppleMobile, isStandaloneWebApp, subscribePwaInstall } from './lib/pwa-install';
import { siteOrigin } from './website/seo';

const guides = [
  { id: 'ios', label: 'iPhone / iPad', steps: ['Open the Orellis sign-in page in Safari, not inside another app.', 'Tap Share, then Add to Home Screen. If Open as Web App appears, leave it enabled.', 'Tap Add. Open Orellis from your Home Screen.'] },
  { id: 'android', label: 'Android', steps: ['Open the Orellis sign-in page in Chrome.', 'Tap the three-dot menu, then Install app or Add to Home screen.', 'Confirm Install or Add, then open Orellis from your Home screen.'] },
  { id: 'desktop', label: 'Computer', steps: ['Open the Orellis sign-in page in Chrome or Edge.', 'Choose the install icon in the address bar, or find Install in the browser menu under Apps or Cast, save, and share.', 'Confirm Install. If the option is unavailable, bookmark the sign-in page instead.'] },
] as const;
type Platform = typeof guides[number]['id'];
const focus = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#946e14] focus-visible:ring-offset-2';

export function InstallBanner() {
  const id = useId();
  const [platform, setPlatform] = useState<Platform>(() => typeof navigator === 'undefined' ? 'desktop' : isAppleMobile() ? 'ios' : /Android/i.test(navigator.userAgent) ? 'android' : 'desktop');
  const [installState, setInstallState] = useState(getPwaInstallState);
  const [working, setWorking] = useState(false);
  const [status, setStatus] = useState('');
  const inProgress = useRef(false);
  useEffect(() => subscribePwaInstall(setInstallState), []);

  async function install() {
    const installer = installState.prompt;
    if (!installer || inProgress.current) return;
    inProgress.current = true;
    setWorking(true);
    setStatus('');
    try {
      await installer.prompt();
      const { outcome } = await installer.userChoice;
      setStatus(outcome === 'accepted' ? 'Install confirmed. Open the Orellis icon on your device to start the app.' : 'Installation cancelled. You can still use the steps below.');
    } catch {
      setStatus('The browser couldn’t open its install prompt. Use the steps below.');
    } finally {
      clearPwaInstallPrompt();
      setWorking(false);
      inProgress.current = false;
    }
  }

  if (typeof document !== 'undefined' && (document.documentElement.dataset.orellisNative === 'true' || isStandaloneWebApp())) return null;
  if (installState.installed) return <p role="status" className="mt-6 flex items-center gap-2 rounded-xl border border-[#ddcd9b] bg-[#fcf9ef] p-4 text-sm font-semibold text-navy"><AppIcon name="check" />Orellis is installed on this device. Open its icon to use it in its own window.</p>;

  const guide = guides.find(item => item.id === platform)!;
  return <section aria-labelledby={`${id}-install`} className="mt-6 rounded-2xl border border-[#ddcd9b] bg-[#fcf9ef] p-4 text-navy sm:p-5">
    <div className="flex items-center gap-3">
      <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#ddcd9b] bg-white text-[#795b0c]"><AppIcon name="phone" /></span>
      <h2 id={`${id}-install`} className="font-serif text-base font-bold">Install the Orellis web app</h2>
    </div>
    <p className="mt-3 text-sm leading-6 text-slate-700">Add Orellis to your Home Screen or computer directly from your browser. No app store or separate download is needed.</p>
    {installState.prompt && platform !== 'ios' && <button type="button" disabled={working} onClick={() => void install()} className={`mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-navy px-4 py-2 text-sm font-semibold text-white hover:bg-[#173b65] disabled:cursor-wait ${focus}`}>{working ? 'Waiting for browser…' : 'Install on this device'}<AppIcon name="arrow" className="!h-4 !w-4" /></button>}
    <div role="group" aria-label="Installation instructions by device" className="mt-4 grid grid-cols-3 gap-1 rounded-xl border border-[#ddcd9b] bg-white p-1">
      {guides.map(({ id: value, label }) => <button key={value} type="button" aria-pressed={platform === value} onClick={() => setPlatform(value)} className={`min-h-11 min-w-0 rounded-lg px-1 py-2 text-sm font-semibold leading-5 ${focus} ${platform === value ? 'bg-navy text-white' : 'hover:bg-slate-100'}`}>{label}</button>)}
    </div>
    {status && <p role="status" className="mt-3 text-sm leading-6 text-slate-700">{status}</p>}
    <div aria-live="polite" className="mt-4">
      <h3 className="text-sm font-bold">{guide.label} installation steps</h3>
      <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm leading-6 text-slate-700">{guide.steps.map(step => <li key={step}>{step}</li>)}</ol>
    </div>
    {typeof window !== 'undefined' && window.location.origin !== siteOrigin && <a href={`${siteOrigin}/workspace`} target="_blank" rel="noopener noreferrer" className={`mt-2 inline-flex min-h-11 items-center gap-2 rounded-md text-sm font-semibold underline decoration-gold underline-offset-4 ${focus}`}>Open the published sign-in page <AppIcon name="arrow" className="!h-4 !w-4" /></a>}
    <p className="mt-3 border-t border-[#ddcd9b] pt-3 text-sm leading-6 text-slate-700">An internet connection is still needed to use the workspace.</p>
  </section>;
}
