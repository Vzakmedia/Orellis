import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import { nativeShiftChannels } from '../../supabase/functions/_shared/native-shift-alerts';

export async function prepareAndroidChannels() {
  if (Capacitor.getPlatform() !== 'android') return;
  const { PushNotifications } = await import('@capacitor/push-notifications');
  for (const channel of Object.values(nativeShiftChannels)) {
    await PushNotifications.createChannel({
      id: channel.id, name: channel.name,
      description: 'New shift openings. Open Orellis to see the details.',
      visibility: 0,
      importance: channel.file ? 4 : 2,
      vibration: Boolean(channel.file),
      ...(channel.file ? { sound: channel.file } : {}),
    });
  }
}

type DeviceToken = { provider: 'apns' | 'fcm'; value: string };
type Registration = { status: 'registered'; token: DeviceToken } |
  { status: 'not-configured' | 'permission-required' | 'unavailable' };

// Future enrollment calls this only after authenticated opt-in and server readiness.
// No UI or startup path calls it yet. Never persist or log the returned token here.
export async function registerNativePush(deliveryReady = false, signal?: AbortSignal): Promise<Registration> {
  const platform = Capacitor.getPlatform();
  if (!deliveryReady || (platform !== 'ios' && platform !== 'android')) return { status: 'not-configured' };
  if (signal?.aborted) return { status: 'unavailable' };
  const listeners: PluginListenerHandle[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onAbort: (() => void) | undefined;
  try {
    const { PushNotifications } = await import('@capacitor/push-notifications');
    if ((await PushNotifications.checkPermissions()).receive !== 'granted') return { status: 'permission-required' };
    await prepareAndroidChannels();
    let settle!: (result: Registration) => void;
    const result = new Promise<Registration>(resolve => { settle = resolve; });
    listeners.push(await PushNotifications.addListener('registration', ({ value }) => {
      if (typeof value !== 'string' || !value.trim() || signal?.aborted) settle({ status: 'unavailable' });
      else settle({ status: 'registered', token: { provider: platform === 'ios' ? 'apns' : 'fcm', value } });
    }));
    listeners.push(await PushNotifications.addListener('registrationError', () => settle({ status: 'unavailable' })));
    if (signal?.aborted) return { status: 'unavailable' };
    onAbort = () => settle({ status: 'unavailable' });
    signal?.addEventListener('abort', onAbort, { once: true });
    timer = setTimeout(onAbort, 15000);
    void PushNotifications.register().catch(onAbort);
    return await result;
  } catch {
    return { status: 'unavailable' };
  } finally {
    clearTimeout(timer);
    if (onAbort) signal?.removeEventListener('abort', onAbort);
    await Promise.allSettled(listeners.map(listener => listener.remove()));
  }
}
