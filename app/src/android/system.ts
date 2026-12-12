// What the Android system asks of an app that a desktop window never does: the Back button, going to the background
// (anything not saved yet is saved at once, as Android may end the app without a word), and coming back.
import { App } from '@capacitor/app'
import { registerPlugin } from '@capacitor/core'
import { watch } from 'vue'
import { save, state } from '../data/store'
import { sysScale } from '../app/shell'
import { applyTheme } from '../app/theme'

/** Back does what Esc does: closes the topmost dialog or menu, leaves an edit mode; else goes back in the pages, and
 * from the first page leaves the app. */
function back() {
  const hash = location.hash
  const esc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
  window.dispatchEvent(esc)
  // something answered Esc: a dialog closed (it stops the key), or the page left its edit mode (the address changed)
  if (esc.defaultPrevented || location.hash !== hash) return
  if (hash && hash !== '#/' && history.length > 1) history.back()
  else void App.exitApp()
}

/** Saved before the app goes away (a pause is the last thing Android reliably tells us). */
function flush() { if (state.db && (state.dirty || state.saving) && !state.readOnly) void save() }

const system = registerPlugin<{ fontScale(): Promise<{ scale: number }> }>('System')
/** The system font size: asked at start and whenever the app comes back (it is changed in Android's settings). */
async function readFontScale() {
  try { sysScale.value = (await system.fontScale()).scale || 1 } catch { /* an older build without the plugin */ }
}

export function startAndroid() {
  void readFontScale()
  watch(sysScale, applyTheme)
  void App.addListener('resume', readFontScale)
  void App.addListener('backButton', back)
  void App.addListener('pause', flush)
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush() })
}
