// Letting entries in from outside this world: an imported file (transfer.ts), the GM's publish (sync/follow.ts) and
// another of the user's devices (devicesync/devices.ts) all pass here, so they take in the same. The data check
// (validate.ts) looks at the shape only (links are each path's own business): an entry with a serious problem is
// turned away whole; a field this app doesn't know, or with a value of the wrong kind, is left out and said.
import type { Entry } from '../model/types'
import { TYPES } from '../model/schema'
import { checkEntry, checkField, type Problem } from './validate'

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/** Whether a thing is shaped like an entry at all: an object with an id, a name, fields and a type this app has. */
export const entryShaped = (e: unknown): e is Entry =>
  isObj(e) && typeof e.id === 'string' && typeof e.name === 'string' && isObj(e.fields) && !!TYPES[e.type as Entry['type']]

/** What the data check finds in an incoming entry (on its shape; missing lists and text count as empty). */
export const checkIncoming = (e: Entry): Problem[] =>
  checkEntry({ ...e, aliases: e.aliases ?? [], tags: e.tags ?? [], body: e.body ?? '', visibility: e.visibility ?? 'secret' })

/** Tidy an incoming entry in place: its lists and text made sound, and the fields this app can't use left out. */
export function dropBadParts(c: Entry): Entry {
  c.aliases = Array.isArray(c.aliases) ? c.aliases.filter(a => typeof a === 'string') : []
  c.tags = Array.isArray(c.tags) ? c.tags.filter(a => typeof a === 'string') : []
  c.body = typeof c.body === 'string' ? c.body : ''
  c.visibility = c.visibility === 'known' ? 'known' : 'secret'
  const fields = c.fields as Record<string, unknown>
  for (const [k, v] of Object.entries(fields)) {
    const f = TYPES[c.type].fields.find(x => x.key === k)
    if (!f || checkField(f, v)) delete fields[k]
  }
  return c
}

export interface Admitted {
  /** The entries taken, as copies with what's bad left out. */
  entries: Entry[]
  /** The ids (or names) of those turned away whole. */
  rejected: string[]
  /** Everything the check found: `serious` ones turned their entry away, the rest were left out of it. */
  problems: Problem[]
}

/** One incoming entry: a tidied copy, or null when it's turned away (not an entry, or a serious problem). */
export function admitEntry(e: unknown): { entry: Entry | null; problems: Problem[] } {
  if (!entryShaped(e)) {
    const o = isObj(e) ? e : {}
    const what = typeof o.name === 'string' && o.name ? o.name : typeof o.id === 'string' ? o.id : 'An entry'
    return { entry: null, problems: [{ entry: typeof o.id === 'string' ? o.id : undefined, where: what, message: 'is not an entry this app can read', serious: true }] }
  }
  const problems = checkIncoming(e)
  if (problems.some(p => p.serious)) return { entry: null, problems }
  return { entry: dropBadParts(JSON.parse(JSON.stringify(e)) as Entry), problems }
}

/** Several incoming entries (see admitEntry). */
export function admitEntries(list: readonly unknown[]): Admitted {
  const out: Admitted = { entries: [], rejected: [], problems: [] }
  for (const e of list) {
    const r = admitEntry(e)
    out.problems.push(...r.problems)
    if (r.entry) out.entries.push(r.entry)
    else out.rejected.push(isObj(e) && typeof e.id === 'string' ? e.id : r.problems[0]?.where ?? '?')
  }
  return out
}

/** What was left out, in a few words each, for a notice: "Brakka › Hit points should be a number" (at most `max`). */
export function leftOutText(problems: Problem[], max = 3): string {
  const lines = problems.map(p => `${p.where} ${p.message}`)
  return lines.slice(0, max).join('; ') + (lines.length > max ? `; and ${lines.length - max} more` : '')
}
