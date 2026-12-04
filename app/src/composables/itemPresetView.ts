// Which rule preset an item's Edit form shows (the Rules dropdown beside its aliases): the world's active preset by
// default, which edits the item's own values; another preset edits that preset's own values (presetStats: only what
// differs, items.ts itemFor), the item's showing as hints. The values a preset can have its own of are OWN_KEYS;
// everything else is the same under every preset. The form also leaves out the inputs the shown preset's rules don't
// use (`unused`). One choice per item, kept while the app runs.
import { reactive } from 'vue'
import type { Entry, PresetStats } from '../model/types'
import { activePreset, presets, rule, ruleNumber, type RulesFor } from '../rules/rules'
import { changed } from '../data/edit'

/** The values a preset can have its own of (PresetStats). */
export const OWN_KEYS = ['value', 'weight', 'slots', 'perSlot', 'holds', 'holdsLb', 'armorClass', 'armorType', 'stealthDis', 'damage', 'range', 'properties', 'summary'] as const
export const isOwnKey = (k: string) => (OWN_KEYS as readonly string[]).includes(k)

const views = reactive<Record<string, string>>({})
/** The preset an item's form shows: the one picked, while it exists; else the active one. */
export const viewOf = (e: Entry) => (presets.value.some(p => p.id === views[e.id]) ? views[e.id] : activePreset.value.id)
export const setView = (e: Entry, id: string) => { views[e.id] = id }
const blocks = (e: Entry) => (e.fields.presetStats ?? {}) as Record<string, PresetStats>
/** Whether the form edits a preset's own values: another preset than the active one, or the active one when it
 * already has some of its own (from before, or an import). */
export const editsBlock = (e: Entry, id = viewOf(e)) => id !== activePreset.value.id || !!blocks(e)[id]
/** Whether a preset has values of its own on the item. */
export const hasOwn = (e: Entry, id: string) => Object.keys(blocks(e)[id] ?? {}).length > 0

/**
 * The item as the form edits it under a preset: itself, or a stand-in whose fields are that preset's own values
 * (written into the item's presetStats, made on the first value and dropped when the last goes), so the same inputs
 * (FieldInput, setField) edit either. Marking it changed marks the item.
 */
export function entryFor(e: Entry, id = viewOf(e)): Entry {
  if (!editsBlock(e, id)) return e
  const fields = new Proxy({} as Record<string, unknown>, {
    get: (_t, k) => (blocks(e)[id] as Record<string, unknown> | undefined)?.[k as string],
    has: (_t, k) => k in (blocks(e)[id] ?? {}),
    ownKeys: () => Reflect.ownKeys(blocks(e)[id] ?? {}),
    getOwnPropertyDescriptor: (_t, k) => { const b = blocks(e)[id] as Record<string, unknown> | undefined; return b && k in b ? { configurable: true, enumerable: true, writable: true, value: b[k as string] } : undefined },
    set: (_t, k, v) => {
      const all = (e.fields.presetStats ??= {}) as Record<string, Record<string, unknown>>
      ;(all[id] ??= {})[k as string] = v
      return true
    },
    deleteProperty: (_t, k) => {
      const all = e.fields.presetStats as Record<string, Record<string, unknown>> | undefined
      const b = all?.[id]
      if (!b) return true
      delete b[k as string]
      // an empty block goes (the preset is then as the item), and an empty presetStats with it
      if (!Object.keys(b).length) delete all[id]
      if (all && !Object.keys(all).length) delete e.fields.presetStats
      return true
    },
  })
  return new Proxy(e, {
    get: (t, k) => (k === 'fields' ? fields : (t as unknown as Record<string | symbol, unknown>)[k]),
    set: (t, k, v) => { (t as unknown as Record<string | symbol, unknown>)[k] = v; return true },
  })
}
/** A preset's own values gone: it shows the item's again. */
export function clearOwn(e: Entry, id: string) {
  const all = e.fields.presetStats as Record<string, unknown> | undefined
  if (!all?.[id]) return
  delete all[id]
  if (!Object.keys(all).length) delete e.fields.presetStats
  changed(e)
}

/** The item's fields the preset's rules don't use, left out of the form (their values stay). */
export function unused(id: string): Set<string> {
  const p: RulesFor = presets.value.find(x => x.id === id)
  const out = new Set<string>()
  if (rule('carryingCapacity', p) === 'slots') { out.add('weight'); out.add('holdsLb') } else { out.add('slots'); out.add('perSlot'); out.add('holds') }
  if (ruleNumber('attunementSlots', p) === 0) out.add('attunement')
  if (rule('weaponMastery', p) === 'off') out.add('mastery')
  if (rule('armorStrength', p) === 'off') out.add('strength')
  if (rule('skills', p) === 'none') out.add('stealthDis')
  return out
}
