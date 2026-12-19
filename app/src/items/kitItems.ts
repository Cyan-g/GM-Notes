// Items for starting-equipment lines the world has no item for ("Arrows", "Musical Instrument (lute)"): the SRD's
// weapons, armor and gear from the seed (loaded once, when needed), and the one way such an item is made, for the
// creator's starting gear and the class and background kit editors alike.
import { shallowRef } from 'vue'
import type { Entry } from '../model/types'
import { MARTIAL_WEAPONS, SIMPLE_WEAPONS } from '../model/schema'
import { changed, createEntry } from '../data/edit'
import { norm } from '../model/text'
import { upgradeEntries } from '../data/migrations'
import { itemNamed } from '../entries/lookup'

// The SRD's weapons, armor and gear (the seed's items), for kit lines the world has no item for: a world started from
// an older seed, or a player's world that only has what the GM shares.
const srdGear = shallowRef<Map<string, Entry> | null>(null)
let gearLoading: Promise<void> | null = null
/** Load the SRD's gear (once); itemForKitLine and srdItemNamed find nothing in it before. */
export function loadSrdGear(): Promise<void> {
  gearLoading ??= import('../seed/world.json').then(m => {
    const seed = m.default as unknown as { dataVersion: number; entries: Entry[] }
    const items = upgradeEntries(seed.entries.filter(e => e.type === 'item').map(e => JSON.parse(JSON.stringify(e)) as Entry), seed.dataVersion).entries
    srdGear.value = new Map(items.map(e => [norm(e.name), e]))
  })
  return gearLoading
}
/** Whether the SRD's gear has loaded (the gear step says so while it loads). */
export const srdGearReady = () => srdGear.value != null
/** The SRD item a kit line names ("Arrows" finds "Arrow"), if the app has one. */
export const srdItemNamed = (name: string) => srdGear.value?.get(norm(name)) ?? srdGear.value?.get(norm(name).replace(/s$/, ''))
/** The SRD item of an id (a pack taken from the SRD names its contents by the SRD's ids). */
export const srdItemById = (id: string | undefined) => (id ? [...(srdGear.value?.values() ?? [])].find(e => e.id === id) : undefined)

/** A kit line's name without what's in brackets ("Druidic Focus (sprig of mistletoe)": Druidic Focus). */
const plainName = (name: string) => name.replace(/\s*\(.*\)$/, '').trim() || name
/** The world's item for a kit line, by its name or its name without what's in brackets; "Arrows" finds "Arrow". */
export const worldItemForKitLine = (name: string) => itemNamed(name) ?? itemNamed(plainName(name))

/**
 * A new item, known to players, for a kit line the world has no item for: a copy of the SRD's of that name; else a
 * plain one named without what's in brackets, a weapon or armor where the name says so, else adventuring gear. Load
 * the SRD's gear first (loadSrdGear).
 */
export function itemForKitLine(name: string): Entry {
  const srd = srdItemNamed(name)
  const base = plainName(name)
  const e = srd ? createEntry('item', srd.name, JSON.parse(JSON.stringify(srd.fields))) : createEntry('item', base, guessedFields(base))
  if (srd?.body) e.body = srd.body
  e.visibility = 'known'
  changed(e)
  return e
}
/** What a name says an item is: a weapon of the SRD's ("Spears"), armor or a shield, else adventuring gear. */
function guessedFields(base: string): Record<string, unknown> {
  const weapon = [...SIMPLE_WEAPONS, ...MARTIAL_WEAPONS].find(w => w.toLowerCase() === base.toLowerCase().replace(/s$/, ''))
  if (weapon) return { kind: 'Weapon', baseWeapon: weapon, weaponCategory: SIMPLE_WEAPONS.includes(weapon) ? 'Simple' : 'Martial' }
  if (/\barmor\b|\bmail\b|\bshield\b/i.test(base)) return { kind: 'Armor', ...(/shield/i.test(base) ? { armorType: 'Shield' } : {}) }
  return { kind: 'Adventuring Gear' }
}
