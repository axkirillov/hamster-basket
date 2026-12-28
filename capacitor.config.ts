import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.example.hamsterbasket',
  appName: 'Hamster Basket',
  webDir: 'dist',
  android: {
    // Keep the WebView clear of Android 15+ system bars / edge-to-edge insets.
    adjustMarginsForEdgeToEdge: 'auto'
  },
  server: {
    androidScheme: 'https',
    cleartext: true
  }
};

export default config;
