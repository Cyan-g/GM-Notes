// A player's TaleSpire panel changed their character (electron/talespire.cjs POST /panel/save, then the window's
// TaleSpire news): the window takes it in and saves it as its own change. Only in a player world, only the current
// character, only a character that passes the data check; anything else is left out (the panel reloads and shows the
// saved version). The panel sends the character as it loaded it too (`base`), so only what the player changed there
// is taken: a change that reached the window meanwhile (the GM's damage over a live session, an edit in the window)
// stays.
// The GM's panel changes the fight the same way (takePanelFight): the tracker, and the party characters in it (their
// HP and conditions live on their sheets), each merged with what the window has now.
import type { Entry, Tracker } from '../model/types'
import { state, touch } from './store'
import { changed } from './edit'
import { checkEntry } from './validate'
import { mergeChanges, mergeFight } from './mergeChanges'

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

/** What the GM's panel sends: the fight as it is there and as it had it, and the party characters in it it changed. */
export interface PanelFight { tracker?: unknown; base?: unknown; entries?: { entry?: unknown; base?: unknown }[] }

/** Takes the GM's panel's change to the fight in; says why not when it doesn't (then nothing is taken). */
export function takePanelFight(f: PanelFight): string {
  const d = state.db
  if (!d || state.readOnly) return 'this world is read-only'
  if (d.meta.mode === 'player' || d.follow) return "only the GM's world takes the fight from the panel"
  if (!isObj(f) || !isObj(f.tracker) || !isObj(f.base)) return 'no fight in it'
  const now = (d.tracker ?? { round: 0, turn: -1, combatants: [] }) as unknown as Obj
  const t = mergeFight(clone(now), f.base, f.tracker) as unknown as Tracker
  if (!Array.isArray(t.combatants) || !Number.isFinite(t.round) || !Number.isFinite(t.turn)) return "the fight doesn't look right"
  t.turn = Math.min(t.turn, t.combatants.length - 1)
  // the party characters in the fight, each with only what the panel changed
  const inFight = new Set(t.combatants.map(c => c.entry))
  const take: Entry[] = []
  for (const x of Array.isArray(f.entries) ? f.entries : []) {
    const next = x?.entry as Entry, was = d.entries[next?.id]
    if (!isObj(next) || !isObj(x.base) || x.base.id !== next.id || next.type !== 'pc' || was?.type !== 'pc' || !inFight.has(next.id)) return `${String((next as Entry)?.name ?? 'a character')} isn't in this fight`
    const e = mergeChanges(clone(was) as unknown as Obj, x.base, next as unknown as Obj, DEEPER) as unknown as Entry
    if (checkEntry(e, id => d.entries[id], e.id, d.meta).some(p => p.serious)) return `${e.name} doesn't pass the data check`
    take.push(e)
  }
  d.tracker = t
  for (const e of take) { d.entries[e.id] = e; changed(e) }
  touch()
  return ''
}
