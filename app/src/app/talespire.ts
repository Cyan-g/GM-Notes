// The TaleSpire panel as the window knows it (electron/talespire.cjs): its server's status, kept current, and switching
// it on and off, adding GM Notes to TaleSpire and a new key. The desktop app's only; empty elsewhere.
import { reactive } from 'vue'
import { desktop, type TalespireStatus } from '../storage/desktop'

export const talespire = reactive({ status: null as TalespireStatus | null })
let listening = false

/** The status now, and from then on as it changes (a panel opens or closes in TaleSpire). */
export async function refreshTalespire() {
  const ts = desktop?.talespire
  if (!ts) return
  if (!listening) { listening = true; ts.onStatus(s => { talespire.status = s }) }
  talespire.status = await ts.status()
}
const run = async (job: () => Promise<TalespireStatus>) => { talespire.status = await job() }
export const setTalespire = (on: boolean) => run(() => (on ? desktop!.talespire!.start() : desktop!.talespire!.stop()))
export const addToTalespire = () => run(() => desktop!.talespire!.install())
export const removeFromTalespire = () => run(() => desktop!.talespire!.uninstall())
export const newTalespireKey = () => run(() => desktop!.talespire!.newKey())
