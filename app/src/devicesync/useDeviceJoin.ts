// Joining a world another of the user's devices is pairing (it shows a code): the computers found on this network,
// the join's progress and why it failed. Shared by DeviceJoin.vue (a computer's form) and AddDevice.vue (a phone's steps).
import { onMounted, onUnmounted, ref } from 'vue'
import { errorText } from '../app/errors'
import { desktop } from '../storage/desktop'
import { findPairing, joinDevice } from './devices'

export interface FoundPairing { host: string; port: number; title: string; name: string }
export interface JoinProgress { label: string; done: number; total: number }

// the join's progress is listened to once, for whichever screen joins now (the bridge has no way to stop listening)
let listening = false
let toScreen: ((p: JoinProgress) => void) | null = null

export function useDeviceJoin() {
  const found = ref<FoundPairing[]>([])
  const looking = ref(false)
  const progress = ref<JoinProgress | null>(null)
  const error = ref('')
  async function look() {
    looking.value = true
    try { found.value = await findPairing() } catch { found.value = [] } finally { looking.value = false }
  }
  onMounted(() => {
    void look()
    if (!listening && desktop) { desktop.devices.onJoinProgress(p => toScreen?.(p)); listening = true }
    toScreen = mine
  })
  const mine = (p: JoinProgress) => { progress.value = p }
  onUnmounted(() => { if (toScreen === mine) toScreen = null })
  /** Join with the code. On success the page reloads into the world; false (and `error`) when it failed. */
  async function join(target: string, code: string) {
    error.value = ''
    progress.value = { label: 'Pairing', done: 0, total: 1 }
    try { await joinDevice(target, code); return true } catch (e) {
      error.value = errorText(e)
      progress.value = null
      return false
    }
  }
  return { found, looking, progress, error, look, join }
}

/** A sync or pairing error in plain words (the phone's pages); the raw text stays for "Details". */
export function plainSyncError(raw: string): string {
  const r = raw.toLowerCase()
  if (!raw) return ''
  if (r.includes('wrong code')) return "That code isn't right. Check it on the computer's screen and type it again."
  if (r.includes('pairing right now') || r.includes('not pairing')) return "That computer isn't showing a code any more. Open Add a device on it again."
  if (r.includes("wasn't allowed")) return "It wasn't allowed on the computer. Ask whoever is at it to choose Allow, then try again with a new code."
  if (r.includes('in time') && r.includes('allowed')) return "Nobody said yes on the computer in time. Open Add a device on it again, and choose Allow when it asks."
  if (unreachable(raw)) return "The computer couldn't be reached."
  return raw
}
/** Whether an error says nothing answered there (a wrong address, asleep, a firewall), so another address may work. */
export function unreachable(raw: string) {
  return /failed to connect|timed? ?out|unreachable|econnrefused|econnreset|network|connection|socket|no gm notes session answers/.test(raw.toLowerCase())
}
