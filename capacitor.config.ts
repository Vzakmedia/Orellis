import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'org.orellis.care',
  appName: 'Orellis Care Partners',
  webDir: 'build/distribution/mobile',
  server: { hostname: 'localhost', iosScheme: 'capacitor', androidScheme: 'https' },
};

export default config;
