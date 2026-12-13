// A player on this computer (Share → Add a player on this device): a player copy of the open GM world, listed as
// "<World> (player copy)" and always in player mode. It follows the GM's world as a joined world does (follow.ts), but
// reads the publish from GM Notes' own folder on this computer (root 'here' in electron/main.cjs), so it needs no
// shared folder and no network; "Send now" writes there too. What the player does stays in their copy.
import { ref } from 'vue'
import { db, save, state } from '../data/store'
import { desktop } from '../storage/desktop'
import { PENDING_JOIN, PENDING_NEW_WORLD } from '../data/worlds'
import { hasChanges, planPublish, publish } from './publish'
import { syncStatus } from './follow'

/** The open world's player copies on this computer. */
export const copies = ref<{ dir: string; title: string }[]>([])
export async function loadCopies() { copies.value = desktop?.publish ? await desktop.publish.copies().catch(() => []) : [] }

/** What the player copies were last sent (when), and whether players may know more by now (Send now to update them). */
export async function copyStatus(): Promise<{ sent?: string; behind: boolean }> {
  const p = await planPublish('here')
  return { sent: p.previous, behind: !p.previous || hasChanges(p) }
}

/** A player copy's name in the world list. */
export const copyName = (title: string) => `${title} (player copy)`

/** Set while a new player copy is started: the GM world to go back to once it's filled (StartScreen.vue). */
const PENDING_RETURN = 'dndesk:return-to'
/** The new copy's name, said once back in the GM's world. */
const COPY_MADE = 'dndesk:copy-made'

/**
 * Make a player copy of the open world: what players may know is sent for it (as "Send now" does), then the copy is
 * made and opened once to fill it (as a joined world), and the app comes back to this world (returnFromCopy).
 */
export async function addPlayerCopy(progress?: (done: number, total: number) => void) {
  const back = await desktop!.getFolder('data')
  await publish(await planPublish('here'), progress, ['here'])
  if (state.dirty || state.saving) await save()
  const name = copyName(db().meta.title || 'World')
  await desktop!.publish.addCopy(name)
  try {
    sessionStorage.setItem(PENDING_NEW_WORLD, name); sessionStorage.setItem(PENDING_JOIN, '1')
    if (back) sessionStorage.setItem(PENDING_RETURN, back)
  } catch { /* the start screen asks for the name instead, and the app stays in the copy */ }
  location.reload()
}

/** A new player copy was started and filled: back to the GM's world (true: the page reloads). An error stays to see. */
export async function returnFromCopy(): Promise<boolean> {
  let back: string | null = null
  try { back = sessionStorage.getItem(PENDING_RETURN); sessionStorage.removeItem(PENDING_RETURN) } catch { /* stays in the copy */ }
  if (!back || syncStatus.error) return false
  try { sessionStorage.setItem(COPY_MADE, db().meta.title) } catch { /* not said */ }
  if (state.dirty || state.saving) await save()
  await desktop!.worlds.switch(back)
  location.reload()
  return true
}

/** Back in the GM's world after making a copy: say so (the banner under the top bar). */
export function sayCopyMade() {
  let name: string | null = null
  try { name = sessionStorage.getItem(COPY_MADE); sessionStorage.removeItem(COPY_MADE) } catch { /* nothing to say */ }
  if (name) syncStatus.note = `“${name}” is ready in the world list, in player mode. Send now updates it too.`
}
