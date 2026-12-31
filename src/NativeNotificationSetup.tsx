import { useEffect, useState } from 'react';
import { Capacitor, type PermissionState } from '@capacitor/core';
import { prepareAndroidChannels } from './lib/native-push-registration';

export function NativeNotificationSetup() {
  if (!Capacitor.isNativePlatform()) return null;
  return <DevicePermissions />;
}

function DevicePermissions() {
  const [permission, setPermission] = useState<PermissionState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [checkNumber, setCheckNumber] = useState(0);

  useEffect(() => {
    let active = true;
    async function check() {
      try {
        const { PushNotifications } = await import('@capacitor/push-notifications');
        const result = await PushNotifications.checkPermissions();
        if (result.receive === 'granted') await prepareAndroidChannels();
        if (active) { setPermission(result.receive); setError(''); }
      } catch { if (active) setError('Notification permissions could not be checked on this build. Try reopening Settings.'); }
    }
    const onVisible = () => { if (!document.hidden) void check(); };
    void check();
    document.addEventListener('visibilitychange', onVisible);
    return () => { active = false; document.removeEventListener('visibilitychange', onVisible); };
  }, [checkNumber]);

  async function requestPermission() {
    if (busy) return;
    setBusy(true); setError('');
    try {
      const { PushNotifications } = await import('@capacitor/push-notifications');
      const result = await PushNotifications.requestPermissions();
      if (result.receive === 'granted') await prepareAndroidChannels();
      setPermission(result.receive);
      // Permission is separate from device enrollment; this build never requests a token.
    } catch { setError('The notification setup could not be completed. You can try again or check your phone settings.'); }
    finally { setBusy(false); }
  }

  return <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-3 text-navy">
    <h4 className="text-sm font-semibold">Phone notifications</h4>
    <p className="text-sm leading-6 text-slate-700">Prepare this phone for new-shift alerts on the lock screen. Apple and Firebase delivery are not connected yet, so allowing notifications won’t send an alert now.</p>
    {permission === 'granted' && <p role="status" className="text-sm font-semibold">Delivery not connected. Check your phone settings for notification and lock-screen options.</p>}
    {permission === 'denied' && <p role="status" className="text-sm">Notifications are off. To change this, open your phone’s settings for Orellis.</p>}
    {(permission === 'prompt' || permission === 'prompt-with-rationale') && <button type="button" disabled={busy} onClick={() => void requestPermission()} className="min-h-11 rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white hover:bg-[#173b65] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy disabled:cursor-wait">{busy ? 'Opening phone prompt…' : 'Allow phone notifications'}</button>}
    {permission === null && !error && <p role="status" className="text-sm">Checking phone permissions…</p>}
    {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
    {error && permission === null && <button type="button" onClick={() => { setError(''); setCheckNumber(value => value + 1); }} className="min-h-11 rounded-lg border border-slate-400 px-4 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy">Retry permission check</button>}
  </section>;
}
