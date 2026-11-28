// What a publish is (Published) and the parts both sides use: shared by sync/publish.ts (the DM's side), sync/follow.ts
// (a player's) and sync/live.ts (live sessions). Split out of sync.ts.
import type { Entry, Id, Relation } from '../model/types'
import { type ListOption } from '../model/lists'
import { state } from '../store'
import type { RulesMeta } from '../rules'
import type { TravelMode } from '../travel'
import { stable } from '../transfer'
import { type Removals } from '../partySync'

export const PUBLISH_FORMAT = 'dndesk-publish'
/** Entry types players can keep their own notes on (people and places). */
export const NOTE_TYPES = ['npc', 'organization', 'place', 'deity', 'event']

export interface Published {
  format: typeof PUBLISH_FORMAT
  version: 1
  worldId: string
  title: string
  dataVersion: number
  published: string
  entries: Entry[]
  relations: Relation[]
  /** Every dropdown list. */
  options: Record<string, ListOption[]>
  /** Names of entries referenced but not shared. */
  names: Record<Id, string>
  /** The ruleset is null when the DM keeps the standard rules (missing in publishes from before it was shared). */
  world: { calendar: unknown; eventCategories: unknown; today: unknown; rules?: RulesMeta | null; currency?: string | null; travelModes?: TravelMode[] | null }
  /** Data path → file name in files/. */
  files: Record<string, string>
  /** The characters among the entries (as NPCs), with the player's world each came from: theirs stays out there. */
  party?: { id: Id; player?: string }[]
  /** The characters the DM took out of campaigns, by their player's world: their id → campaign → when. */
  removals?: Record<string, Record<Id, Removals>>
}

export const decode = (b: Uint8Array | null) => (b ? new TextDecoder().decode(b) : null)
const extOf = (p: string) => { const m = p.match(/\.[a-z0-9]{1,6}$/i); return m ? m[0].toLowerCase() : '' }
async function hashOf(blob: Blob) {
  const buf = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 32)
}
export const content = (e: Entry) => stable({ ...e, updated: undefined, created: undefined })
/**
 * The content names of pictures and files already worked out, by path and size: the app never rewrites a picture in
 * place (a new one gets a new name), so a send only reads the files again, without hashing each one.
 */
const hashes = new Map<string, string>()
/** A data file's name in a publish (its content's hash): known again without reading it while its size and change time
 * stay the same; null for a file that isn't there. */
export async function fileName(p: string, st: { size: number; mtime: number } | null | undefined): Promise<string | null> {
  if (st === null) return null
  const key = st ? `${p}|${st.size}|${st.mtime}` : undefined
  const known = key ? hashes.get(key) : undefined
  if (known) return known
  const b = await state.storage!.readBlob(p)
  if (!b) return null
  const name = (await hashOf(b)) + extOf(p)
  if (key) hashes.set(key, name)
  return name
}
/** The parts of the world besides entries a publish carries, with how a change to each is named. */
export const WORLD_PARTS = [
  ['today', "today's date"], ['calendar', 'the calendar'], ['eventCategories', 'the event categories'],
  ['rules', 'the ruleset'], ['travelModes', 'the travel paces'],
] as const
