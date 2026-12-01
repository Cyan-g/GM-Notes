// The Android app (phase 0 of review/2026-11-30 android plan.md): the same Vite build in a WebView.
import type { CapacitorConfig } from '@capacitor/cli'

// CAP_DEV_URL=http://localhost:5173 npx cap sync android: the app loads the dev server (adb reverse tcp:5173 tcp:5173) instead of its own files.
const dev = process.env.CAP_DEV_URL

const config: CapacitorConfig = {
  appId: 'io.github.cyan_g.gm_notes',
  appName: 'GM Notes',
  webDir: 'dist',
  android: { backgroundColor: '#14110f' },
  ...(dev ? { server: { url: dev, cleartext: true } } : {}),
}
export default config
