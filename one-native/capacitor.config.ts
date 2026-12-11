import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.one.focus',
  appName: 'ONE',
  webDir: '../one',
  bundledWebRuntime: false,
  backgroundColor: '#f6f5f0',
  android: {
    allowMixedContent: false
  },
  ios: {
    contentInset: 'automatic'
  }
};

export default config;
