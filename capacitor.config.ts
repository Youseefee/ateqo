import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "app.ateqo.finance",
  appName: "عتيقو",
  webDir: "dist",
  server: {
    androidScheme: "https",
  },
  android: {
    backgroundColor: "#F6F4EF",
    allowMixedContent: false,
  },
  plugins: {
    LocalNotifications: {
      smallIcon: "ic_stat_ateqo",
      iconColor: "#16423C",
      sound: "default",
    },
    CapacitorUpdater: {
      autoUpdate: false,
      statsUrl: "",
    },
    SystemBars: {
      insetsHandling: "native",
    },
  },
};

export default config;
