import type { CapacitorConfig } from '@capacitor/cli';

const appId = process.env.ORELLIS_MOBILE_APP_ID;
if (!appId || !/^[A-Za-z][A-Za-z0-9]*(\.[A-Za-z][A-Za-z0-9]*){2,}$/.test(appId)) {
  throw new Error('Set ORELLIS_MOBILE_APP_ID to the organization-approved iOS bundle and Android application ID.');
}

const config: CapacitorConfig = {
  appId,
  appName: 'Orellis Care Partners',
  webDir: 'build/distribution/mobile',
  server: { hostname: 'localhost', iosScheme: 'capacitor', androidScheme: 'https' },
};

export default config;
