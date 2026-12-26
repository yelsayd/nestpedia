import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "family.nestpedia.reader",
  appName: "Nestpedia",
  webDir: "ipad/dist",
  ios: {
    contentInset: "automatic",
    limitsNavigationsToAppBoundDomains: false,
  },
  server: {
    iosScheme: "capacitor",
  },
};

export default config;
