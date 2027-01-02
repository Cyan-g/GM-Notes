// The optional lock on GM worlds on a computer a GM shares with a player (electron/lock.cjs keeps a salted hash of the
// PIN in this computer's settings, never in a world). While locked, the world list and the start screen offer only the
// players' worlds and a "GM… 🔒" row that asks for the PIN. A door lock, not a safe: LOCK_NOTE says so.
import { nextTick } from 'vue'
import { playerMode, save, state } from './store'
import { loadWorlds, openOther, worlds } from './worlds'
import { desktop } from '../storage/desktop'
import { ask } from '../app/ask'
import { ui } from '../app/ui'

/** What the lock is and isn't, in plain words, wherever it's set up. */
export const LOCK_NOTE = "A door lock, not a safe: it keeps honest people out of your GM worlds in GM Notes. The world files stay on this computer, readable by anyone who looks for them. To really keep your secrets, give the player their own Windows account."

/** A PIN is 4 to 6 digits (as electron/lock.cjs checks). */
export const validPin = (pin: string) => /^\d{4,6}$/.test(pin)

/** Type the PIN: true when it's right, and the world list then shows the GM worlds. */
export async function unlock(pin: string): Promise<boolean> {
  const ok = await desktop!.lock.unlock(pin)
  if (ok) await loadWorlds()
  return ok
}

/** Lock GM worlds now: an open GM world is saved and closed, and the app goes to the players' world opened last (the
 * start screen if there's none). */
export async function lockNow() {
  if (state.dirty || state.saving) await save()
  // a players' world stays open; a GM world was closed (the computer decides which, as it does when opening one)
  if (await desktop!.lock.lock()) openOther(); else await loadWorlds()
}

// ---- a GM world paired onto a computer that has a player's world: the lock is offered once, after the pairing ----
const OFFER_KEY = 'gm-notes-offer-lock'
/** Before joining a world from another device: remember to offer the lock if this computer has players' worlds and no
 * PIN yet (whether the joined world is a GM's is known only once it's open). */
export async function noteJoinForLock() {
  if (!desktop?.lock) return
  await loadWorlds()
  if (worlds.lockSet || !worlds.list.some(w => w.player)) return
  try { sessionStorage.setItem(OFFER_KEY, '1') } catch { /* not offered */ }
}
/** After the page reloads into the joined world: a GM world is offered the lock (Share → A player on this computer). */
export async function offerLock() {
  let noted = false
  try { noted = sessionStorage.getItem(OFFER_KEY) === '1'; sessionStorage.removeItem(OFFER_KEY) } catch { /* nothing noted */ }
  if (!noted || playerMode.value || state.db?.follow) return
  const yes = await ask({
    title: 'Lock GM worlds on this computer?',
    text: "This computer also has a player's world. With a PIN, GM worlds like this one open only after it's typed, and the app starts in the player's world. A door lock, not a safe.",
    yes: 'Set a PIN…', no: 'Not now',
  })
  if (!yes) return
  ui.publishOpen = true
  await nextTick(); await nextTick()
  const box = document.querySelector<HTMLDetailsElement>('.device-lock')
  if (box) { box.open = true; box.scrollIntoView({ block: 'center' }) }
}
