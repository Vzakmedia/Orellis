import { useSyncExternalStore } from 'react';

const modes = [['system', 'System'], ['light', 'Light'], ['dark', 'Dark']] as const;
function subscribe(callback: () => void) {
  window.addEventListener('orellis-appearance-applied', callback);
  return () => window.removeEventListener('orellis-appearance-applied', callback);
}
function currentMode() {
  const saved = document.documentElement.dataset.themeMode;
  return saved === 'light' || saved === 'dark' ? saved : 'system';
}

export function AppearanceControl({ compact = false }: { compact?: boolean }) {
  const mode = useSyncExternalStore(subscribe, currentMode);
  return <label className={`appearance-control relative inline-flex min-h-11 shrink-0 items-center rounded-lg border text-sm font-semibold ${compact ? 'w-11 justify-center' : 'gap-2 pl-3'}`}>
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className="pointer-events-none h-5 w-5 shrink-0">
      {mode === 'dark' ? <path d="M20.4 15.6A8.8 8.8 0 0 1 8.4 3.5a8.9 8.9 0 1 0 12 12.1Z"/> : mode === 'light' ? <><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></> : <><rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8m-4-4v4"/></>}
    </svg>
    {!compact && <span aria-hidden="true">Appearance</span>}
    <select aria-label="Appearance" value={mode} title="Appearance"
      onChange={event => window.dispatchEvent(new CustomEvent('orellis-appearance-change', { detail: event.currentTarget.value }))}
      className={compact ? 'absolute inset-0 h-full w-full cursor-pointer opacity-0' : 'min-h-11 cursor-pointer rounded-r-lg bg-transparent py-2 pl-2 pr-2 text-sm'}>
      {modes.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    </select>
  </label>;
}

export function WorkspaceAppearance() {
  return <div className="appearance-bar flex justify-end px-4 py-1 sm:px-8"><AppearanceControl /></div>;
}
