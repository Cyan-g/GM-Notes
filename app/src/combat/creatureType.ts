// A stat block's creature type (Statblock.creatureType): stored as the option id of the world's type list
// ("creature.creatureType", lists.ts), with its tags in brackets after it as typed ("Humanoid (goblinoid)"), and shown
// with the option's label. The one place a type is read, written and compared: both block forms, the creature list
// and its facet, the page's one-line summary and Wild Shape's Beasts.
import { listOptions } from '../data/store'

const TYPE_LIST = 'creature.creatureType'

/** The type list's options (for a dropdown). */
export const creatureTypeOptions = () => listOptions(TYPE_LIST)
/** A stored type's parts: the type and its tags ("Humanoid (goblinoid)" → Humanoid, goblinoid). */
export function typeParts(raw?: string): { base: string; tags: string } {
  const m = (raw ?? '').match(/^\s*([^(]*?)\s*(?:\((.*)\))?\s*$/)
  return { base: m?.[1] ?? '', tags: (m?.[2] ?? '').trim() }
}
/** The list option a typed type is (by id or label, any case); a type the list doesn't have, as typed. */
export function typeId(base: string): string {
  const t = base.trim().toLowerCase()
  return creatureTypeOptions().find(o => o.id.toLowerCase() === t || o.label.toLowerCase() === t)?.id ?? base.trim()
}
/** What a block stores for a type and its tags (none for no type). */
export function typeLine(base: string, tags = ''): string | undefined {
  const id = typeId(base)
  return id ? (tags.trim() ? `${id} (${tags.trim()})` : id) : undefined
}
/** A stored type's option id, without the tags. */
export const typeIdOf = (raw?: string) => typeId(typeParts(raw).base)
/** A stored type's label, without the tags ("humanoid (goblinoid)" → "Humanoid"). */
export function typeLabelOf(raw?: string): string | undefined {
  const id = typeIdOf(raw)
  if (!id) return undefined
  return creatureTypeOptions().find(o => o.id === id)?.label ?? id[0].toUpperCase() + id.slice(1)
}
/** A stored type as a block prints it: the label with the tags ("Humanoid (goblinoid)"). */
export function typeText(raw?: string): string | undefined {
  const label = typeLabelOf(raw), { tags } = typeParts(raw)
  return label && (tags ? `${label} (${tags})` : label)
}
/** Whether a stored type is this list option (Wild Shape's Beast); a swarm counts as what it's a swarm of ("Swarm of
 * Tiny Beasts" is Beast). */
export function isCreatureType(raw: string | undefined, id: string): boolean {
  const base = typeParts(raw).base, swarm = base.match(/^swarm of (?:(?:tiny|small|medium|large) )?(.+?)s?$/i)
  return typeId(swarm ? swarm[1] : base).toLowerCase() === id.toLowerCase()
}
