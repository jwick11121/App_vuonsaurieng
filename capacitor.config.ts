import type {CapacitorConfig} from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.vuonsaurieng.app',
  appName: 'Vuon Sau Rieng',
  webDir: 'dist',
  plugins: {
    CapacitorHttp: {
      enabled: true,
    },
    LocalNotifications: {
      smallIcon: 'ic_stat_durian',
      iconColor: '#235337',
      sound: 'alert_chime.wav',
    },
  },
  server: {
    androidScheme: 'https',
    // Chỉ bật cleartext: true khi dùng chế độ nhập IP LAN thủ công (http://192.168.x.x)
    cleartext: true,
  },
};

export default config;
