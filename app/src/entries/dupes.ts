// Entries of one type with the same name (three Wizards, every spell in 5e and in Shadowdark) look alike in a list, the
// search box or a link. Such an entry carries a small tag with the rule presets it's tagged for ("5e", "Shadowdark"),
// shown beside its name (PresetTag.vue); an entry whose name is its own gets none.
import { computed } from 'vue'
import type { Entry } from '../model/types'
import { norm } from '../model/text'
import { entries } from '../data/store'
import { presets } from '../rules/rules'

const key = (e: Entry) => `${e.type}|${norm(e.name).trim()}`
const counts = computed(() => {
  const m = new Map<string, number>()
  for (const e of entries.value) m.set(key(e), (m.get(key(e)) ?? 0) + 1)
  return m
})

/** The rule presets of an entry that shares its name with another of its type: their names, or '' (a unique name,
 * or no preset tagged: then nothing tells them apart but their pages). */
export function dupTag(e: Entry | undefined): string {
  if (!e || (counts.value.get(key(e)) ?? 0) < 2) return ''
  const ids = (e.fields as { presets?: string[] }).presets ?? []
  return ids.map(id => presets.value.find(p => p.id === id)?.name).filter(Boolean).join(', ')
}
