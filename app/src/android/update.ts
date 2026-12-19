// A new version on a phone: looked up on GitHub when the app starts, then (on the update bar's Download) downloaded in
// the app, checked (SystemPlugin.java: complete, newer, signed with the same key) and handed to Android's installer.
// A browser download of the APK can come out incomplete or be refused with nothing but "App not installed"; here a
// problem is said in plain words on the bar.
import { App } from '@capacitor/app'
import type { PluginListenerHandle } from '@capacitor/core'
import type { UpdateInfo } from '../storage/desktop'
import { system } from './systemPlugin'
import { startWork } from '../app/backgroundWork'

const LATEST = 'https://api.github.com/repos/Cyan-g/GM-Notes/releases/latest'

/** "1.2.10" is newer than "1.2.9". */
function isNewer(a: string, b: string) {
  const x = a.split('.').map(Number), y = b.split('.').map(Number)
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0)
  return false
}

let tell: (info: UpdateInfo) => void = () => {}
let found: { version: string; url: string; size: number } | null = null

/** Looks for a newer release; the bar offers it (state "available"). */
export function watchUpdates(cb: (info: UpdateInfo) => void) {
  tell = cb
  void (async () => {
    try {
      const [{ version }, rel] = await Promise.all([App.getInfo(), fetch(LATEST).then(r => (r.ok ? r.json() : null))])
      const tag = String(rel?.tag_name ?? '').replace(/^v/, '')
      if (!tag || !isNewer(tag, version)) return
      const apk = (rel?.assets ?? []).find((a: { name: string }) => /\.apk$/i.test(a.name))
      if (apk) found = { version: tag, url: apk.browser_download_url, size: Number(apk.size) || 0 }
      // no APK in the release (its Android build failed): the bar links to the release page instead
      cb({ state: 'available', version: tag, url: apk ? undefined : rel.html_url })
    } catch { /* offline, or no release yet */ }
  })()
}

/** Downloads the new version, showing how far on the bar; false if there is none to download. */
export async function downloadUpdate() {
  const f = found
  if (!f) return false
  tell({ state: 'downloading', version: f.version, percent: 0 })
  // finishes even if the app leaves the screen meanwhile (app/backgroundWork.ts)
  const work = startWork(`Downloading GM Notes ${f.version}`)
  const progress = await system.addListener('updateProgress', e => { tell({ state: 'downloading', version: f.version, percent: e.percent }); work.progress(e.percent, 100) })
  try {
    await system.downloadUpdate({ url: f.url, size: f.size })
    tell({ state: 'ready', version: f.version })
    return true
  } catch (e) {
    tell({ state: 'failed', version: f.version, message: e instanceof Error ? e.message : String(e) })
    return false
  } finally { void progress.remove(); work.end() }
}

/** Opens Android's installer. The first time, Android's setting to let GM Notes install apps opens instead: once it's
 * on and the app comes back, the installer opens by itself. */
let waiting: PluginListenerHandle | null = null
export async function installUpdate() {
  try {
    if (!(await system.installUpdate()).asked) return true
    // one wait for the setting, however often Install was tapped
    void waiting?.remove()
    const back = waiting = await App.addListener('resume', async () => {
      void back.remove()
      if (waiting === back) waiting = null
      if ((await system.canInstall()).value) await system.installUpdate()
    })
    return true
  } catch (e) {
    if (found) tell({ state: 'failed', version: found.version, message: e instanceof Error ? e.message : String(e) })
    return false
  }
}
