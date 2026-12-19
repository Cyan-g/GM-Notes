// The app's own Android plugin (android/app/src/main/java/.../SystemPlugin.java), in a module of its own so that the
// bridge (android/update.ts) can use it without loading the store, which needs the bridge in place first.
import { registerPlugin, type PluginListenerHandle } from '@capacitor/core'

/** The app's own plugin (SystemPlugin.java); its update calls are used by android/update.ts. */
export const system = registerPlugin<{
  fontScale(): Promise<{ scale: number }>
  cutout(): Promise<{ left: number; right: number }>
  downloadUpdate(o: { url: string; size: number }): Promise<void>
  installUpdate(): Promise<{ asked: boolean }>
  canInstall(): Promise<{ value: boolean }>
  /** Work is running (android/backgroundWork.ts): the app keeps going off screen, with a notification saying so. */
  keepWorking(o: { text: string; done: number; total: number }): Promise<void>
  doneWorking(): Promise<void>
  addListener(event: 'updateProgress', cb: (e: { percent: number }) => void): Promise<PluginListenerHandle>
}>('System')
