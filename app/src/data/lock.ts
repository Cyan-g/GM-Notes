// The optional lock on GM worlds on a computer a GM shares with a player (electron/lock.cjs keeps a salted hash of the
// PIN in this computer's settings, never in a world). While locked, the world list and the start screen offer only the
// players' worlds and a "GM… 🔒" row that asks for the PIN. A door lock, not a safe: LOCK_NOTE says so.
import { save, state } from './store'
import { loadWorlds } from './worlds'
import { desktop } from '../storage/desktop'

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

/** Lock GM worlds now: an open GM world is saved and closed, and the app goes to the start screen. */
export async function lockNow() {
  if (state.dirty || state.saving) await save()
  // a players' world stays open; a GM world was closed (the computer decides which, as it does when opening one)
  if (await desktop!.lock.lock()) location.reload(); else await loadWorlds()
}
