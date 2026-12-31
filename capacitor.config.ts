import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'org.orellis.care',
  appName: 'Orellis Care Partners',
  webDir: 'build/distribution/mobile',
  server: { hostname: 'localhost', iosScheme: 'capacitor', androidScheme: 'https' },
  // The inbox already handles foreground sound; do not play a second iOS alert.
  plugins: { PushNotifications: { presentationOptions: [] } },
};

export default config;
