import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.coldfeverotc.customer',
  appName: 'Cold Fever OTC',
  webDir: 'dist-mobile',
  android: {
    allowMixedContent: false,
  },
}

export default config
