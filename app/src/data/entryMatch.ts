// Which entry an incoming one is, when the ids differ: the import's rule (transfer.ts readImport), and the one copying
// to another world (copyToWorld.ts) asks with, so its preview of what's missing there says what the import will do.
// Plain functions, no app state, so the tests run it on its own.
import type { Entry } from '../model/types'
import { stable } from '../model/text'

/** A name as import matches it (an entry's, an alias, a choice's label): trimmed, in any case. */
export const matchName = (s: string) => s.trim().toLowerCase()

/** What an entry is matched by when the ids differ: its type, names and rule presets. */
export interface Matchable { type: string; name: string; aliases: string[]; presets: string[] }
export const matchOf = (e: Entry): Matchable =>
  ({ type: e.type, name: e.name, aliases: e.aliases ?? [], presets: Array.isArray(e.fields.presets) ? e.fields.presets : [] })
const presetKey = (m: Matchable) => stable([...m.presets].sort())

/**
 * Of `here`, the entry an incoming one (`e`) is taken to be when the ids differ: the same type and the same rule presets
 * (a Shadowdark Wizard isn't the 5e one), and its name, else one of its aliases, is e's name.
 */
export function findByName<T>(here: T[], as: (h: T) => Matchable, e: Matchable): T | undefined {
  const name = matchName(e.name), key = presetKey(e)
  const same = here.filter(h => { const m = as(h); return m.type === e.type && presetKey(m) === key })
  return same.find(h => matchName(as(h).name) === name) ?? same.find(h => as(h).aliases.some(a => matchName(a) === name))
}

/** What another world has, as far as telling what a copy needs: each entry's id, type, names and rule presets. */
export interface TheirEntry { id: string; type: string; name: string; aliases: string[]; presets?: string[] }
const theirMatch = (t: TheirEntry): Matchable => ({ type: t.type, name: t.name, aliases: t.aliases ?? [], presets: t.presets ?? [] })

/** Whether the other world has this entry: the one its import will update (the same id, else as findByName). */
export function hasIn(e: Entry, theirs: TheirEntry[]): boolean {
  return theirs.some(t => t.type === e.type && t.id === e.id) || !!findByName(theirs, theirMatch, matchOf(e))
}
