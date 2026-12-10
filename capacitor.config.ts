import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.abstracker.portal',
  appName: 'ABSTracker',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    allowNavigation: [
      'abstracker-devices.firebaseapp.com',
      'abstracker-devices-default-rtdb.firebaseio.com',
      '*.googleapis.com',
      '*.firebaseio.com',
    ],
  },
  plugins: {
    LocalNotifications: {
      smallIcon: 'ic_stat_abstracker',
      iconColor: '#E11D48',
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#0f172a',
    },
  },
};

export default config;
