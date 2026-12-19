// The SRD 5.2.1 monsters (seed/srd-monsters.json, read from the SRD's text): loaded when first needed, found by name.
// A source to copy from (a stat block's "From an SRD monster", StatsCard), not a link: a creature keeps its own copy.
// Data saved before version 42 named them instead; the upgrade writes their stats in (srdLookupFor). The file has the
// SRD's text as read: its condition immunities are names, made condition ids when a block is copied (srdBlock).
import { computed, shallowRef } from 'vue'
import type { Statblock } from '../model/types'
import type { SrdLookup } from '../data/migrations'
import { conditionIdsFromText } from '../rules/conditionList'
import type { RulesFor } from '../rules/rules'

/** A block as the file has it: condition immunities as the names the SRD prints ("Exhaustion, Poisoned"). */
type SrdBlock = Omit<Statblock, 'conditionImmunities'> & { conditionImmunities?: string }
interface SrdMonster { name: string; statblock: SrdBlock }
const data = shallowRef<Map<string, SrdMonster> | null>(null)
let loading: Promise<void> | null = null
/** Load the monsters (once). */
export function loadSrdMonsters(): Promise<void> {
  loading ??= import('../seed/srd-monsters.json').then(m => { data.value = new Map((m.default.monsters as SrdMonster[]).map(x => [x.name.toLowerCase(), x])) })
  return loading
}
/** Whether the monsters have loaded (a form says so while they load). */
export const srdMonstersReady = computed(() => data.value != null)
/** The monsters' names, for a picker (empty until loaded). */
export const srdMonsterNames = computed(() => (data.value ? [...data.value.values()].map(x => x.name) : []))
/** An SRD monster by name: exactly, else the one name that starts with it ("Sahuagin" → Sahuagin Warrior). */
function srdMonster(name?: string): SrdMonster | undefined {
  if (!name) return undefined
  if (!data.value) { void loadSrdMonsters(); return undefined }
  const n = name.trim().toLowerCase()
  const exact = data.value.get(n)
  if (exact) return exact
  const starts = [...data.value.values()].filter(x => x.name.toLowerCase().startsWith(n + ' '))
  return starts.length === 1 ? starts[0] : undefined
}
/** An SRD monster's stat block as a block keeps it (undefined until they've loaded): its condition immunities as the
 * conditions they name under `who`'s rules (the preset it's copied to). */
export function srdBlock(name?: string, who?: RulesFor): Statblock | undefined {
  const m = srdMonster(name)
  if (!m) return undefined
  const { conditionImmunities: names, ...rest } = m.statblock
  const ids = names ? conditionIdsFromText(names, who) : []
  return { ...JSON.parse(JSON.stringify(rest)) as Statblock, ...(ids.length ? { conditionImmunities: ids } : {}) }
}
/** What upgrading data of this version needs: the monsters by name (loaded first) for data older than 42, which
 *  named them (migrations.ts step 42); nothing for newer data, so opening a world doesn't load them. */
export async function srdLookupFor(version: number | undefined): Promise<SrdLookup | undefined> {
  if ((version ?? 1) >= 42) return undefined
  await loadSrdMonsters()
  return name => srdBlock(name)
}
