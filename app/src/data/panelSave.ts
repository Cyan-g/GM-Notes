// A player's TaleSpire panel changed their character (electron/talespire.cjs POST /panel/save, then the window's
// TaleSpire news): the window takes it in and saves it as its own change. Only in a player world, only the current
// character, only a character that passes the data check; anything else is left out (the panel reloads and shows the
// saved version). The panel sends the character as it loaded it too (`base`), so only what the player changed there
// is taken: a change that reached the window meanwhile (the GM's damage over a live session, an edit in the window)
// stays.
import type { Entry } from '../model/types'
import { state } from './store'
import { changed } from './edit'
import { checkEntry } from './validate'
import { mergeChanges } from './mergeChanges'

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v)
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v))

/** Where an entry's parts are merged one level further: its fields, and in them the character sheet. */
const DEEPER = { fields: { sheet: {} } }

/** Takes the panel's change to the character in; says why not when it doesn't. `base`: the character as the panel
 * had it before the change (without it, the panel's version is taken whole). */
export function takePanelSave(entry: unknown, base?: unknown): string {
  const d = state.db
  if (!d || state.readOnly) return 'this world is read-only'
  if (d.meta.mode !== 'player') return 'only a player world takes changes from the panel'
  const next = entry as Entry
  const id = d.meta.currentCharacter
  const now = id ? d.entries[id] : undefined
  if (!isObj(entry) || next.id !== id || next.type !== 'pc' || now?.type !== 'pc') return "it isn't this world's current character"
  const e = (isObj(base) && base.id === id ? mergeChanges(clone(now) as unknown as Obj, base, next as unknown as Obj, DEEPER) : next) as unknown as Entry
  if (checkEntry(e, x => d.entries[x], id, d.meta).some(p => p.serious)) return "it doesn't pass the data check"
  d.entries[id] = e
  changed(e)
  return ''
}
