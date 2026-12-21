// A player's TaleSpire panel changed their character (electron/talespire.cjs POST /panel/save, then the window's
// TaleSpire news): the window takes it in and saves it as its own change. Only in a player world, only the current
// character, only a character that passes the data check; anything else is left out (the panel reloads and shows the
// saved version). When the window changed the same character meanwhile, the newer change (the panel's) wins.
import type { Entry } from '../model/types'
import { state } from './store'
import { changed } from './edit'
import { checkEntry } from './validate'

/** Takes the panel's version of the character in; says why not when it doesn't. */
export function takePanelSave(entry: unknown): string {
  const d = state.db
  if (!d || state.readOnly) return 'this world is read-only'
  if (d.meta.mode !== 'player') return 'only a player world takes changes from the panel'
  const e = entry as Entry
  const id = d.meta.currentCharacter
  if (!e || typeof e !== 'object' || e.id !== id || e.type !== 'pc' || d.entries[id]?.type !== 'pc') return "it isn't this world's current character"
  if (checkEntry(e, x => d.entries[x], id, d.meta).some(p => p.serious)) return "it doesn't pass the data check"
  d.entries[id] = e
  changed(e)
  return ''
}
