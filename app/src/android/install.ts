// Imported first by main.ts: on Android there is no Electron main process, so the pages get the same `window.dndesk`
// (storage/desktop.ts reads it when it loads) from the bridge in this folder. Loaded only on Android, so the desktop
// app doesn't carry it; the pages wait for it (a top-level await) before they start.
import { Capacitor } from '@capacitor/core'

if (Capacitor.isNativePlatform()) {
  const { createBridge } = await import('./bridge')
  ;(window as unknown as { dndesk?: unknown }).dndesk = createBridge()
}
