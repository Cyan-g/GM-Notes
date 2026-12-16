// Crafting time, by the Ruleset's "Crafting time": by value (the kit notes' rule: brewing takes 1 hour per 50 gp of
// the item's value, counted straight through, and does not count as resting), a day of work per 10 GP (2024), or a
// workweek per 50 GP; and what a recipe's ingredients cost.
import type { Entry, CharacterSheet, Crafting, Id, RecipeLine } from '../model/types'
import { get, db, touch } from '../data/store'
import { mainCoin, rule } from '../rules/rules'
import { profsToEdit, sheetOrBlank, sheetToEdit, stackItem } from '../character/sheetData'
import { changed } from '../data/edit'
import { currentPc, profsOf } from '../character/sheet'

/** An ingredient's price (the item's value), in copper; undefined when it has none. */
export const ingredientPrice = (id: Id) => get(id)?.fields.value
/** Recipe lines with what each ingredient costs and what the line comes to (undefined for an unknown price). */
export const recipeRows = (lines: RecipeLine[]) => lines.map(l => {
  const each = ingredientPrice(l.item)
  return { ...l, each, total: each != null ? each * l.amount : undefined }
})
/** What recipe lines are worth together, in copper (an unknown price counts as nothing). */
export const linesCost = (lines: RecipeLine[]) => lines.reduce((s, l) => s + (ingredientPrice(l.item) ?? 0) * l.amount, 0)
/** What a recipe's ingredients are worth together, in copper; undefined for an item without a recipe. */
export const recipeCost = (e: Entry) => {
  const lines = e.fields.recipe
  if (!lines?.length) return undefined
  return linesCost(lines)
}

/** Whole days of work (8 hours) or workweeks (5 such days) an item worth `valueCp` takes, by the Ruleset's pace. */
function workUnits(valueCp: number): { n: number; unit: 'day' | 'workweek' } | undefined {
  const pace = rule('craftingPace'), gp = valueCp / mainCoin()
  if (pace === '2024') return { n: Math.max(1, Math.ceil(gp / 10)), unit: 'day' }
  if (pace === 'workweek') return { n: Math.max(1, Math.ceil(gp / 50)), unit: 'workweek' }
  return undefined
}

/** Minutes to craft an item worth `valueCp` copper (of work, for the day-based paces); undefined without a value.
 *  By value: at least one minute, anything over an hour rounded to whole hours. */
export function craftingMinutes(valueCp: unknown): number | undefined {
  if (typeof valueCp !== 'number' || !(valueCp > 0)) return undefined
  const w = workUnits(valueCp)
  if (w) return w.n * (w.unit === 'day' ? 8 : 40) * 60
  const min = Math.max(1, Math.round((valueCp / (50 * mainCoin())) * 60))
  return min > 60 ? Math.round(min / 60) * 60 : min
}

/** "45 min", "2 h 30 min", "1 day 2 h" (days of 24 hours, since brewing is just time spent). */
export function formatDuration(min: number | undefined): string {
  if (min == null) return ''
  const d = Math.floor(min / 1440), h = Math.floor((min % 1440) / 60), m = min % 60
  return [d && `${d} day${d === 1 ? '' : 's'}`, h && `${h} h`, m && `${m} min`].filter(Boolean).join(' ')
}

/** "2 h", "3 days" (of work), "2 workweeks", by the Ruleset's pace. */
export function craftingTime(valueCp: unknown): string {
  if (typeof valueCp === 'number' && valueCp > 0) {
    const w = workUnits(valueCp)
    if (w) return `${w.n} ${w.unit}${w.n === 1 ? '' : 's'}`
  }
  return formatDuration(craftingMinutes(valueCp))
}
/** The pace in words, for the crafting time's hover. */
export const craftingRule = () => ({
  '2024': 'One day of 8 hours of work per 10 GP of the item’s price (the Ruleset).',
  workweek: 'One workweek (5 days of 8 hours) per 50 GP of the item’s price (the Ruleset).',
} as Record<string, string>)[rule('craftingPace')] ?? 'Brewing takes 1 hour per 50 gp of the item’s value and does not count as resting.'

// ---- the Workbench of the current character, or the world's (moved from sheet.ts) ----
/** An item and how many: an ingredient in the pouch, or something crafted. */
export interface Held { item: Id; qty: number }
/**
 * The Workbench's data: the current character's (recipes and tool proficiencies on the sheet, ingredients and crafted
 * things in the inventory) or, with no current character, the world's own.
 */
export interface Bench {
  tools: string[]
  known: Id[]
  list(which: 'pouch' | 'made'): Held[]
  /** Add (or with a negative n, take out) some of an item. */
  add(which: 'pouch' | 'made', id: Id, n: number): void
  set(which: 'pouch' | 'made', id: Id, qty: number): void
  setTools(t: string[]): void
  setKnown(k: Id[]): void
}
const isIngredient = (id: Id) => get(id)?.fields.kind === 'Ingredient'

export function activeBench(of?: Entry): Bench {
  const pc = of ?? currentPc.value
  if (!pc) {
    const d = db()
    const c: Crafting = (d.crafting ??= { tools: [], known: [], pouch: [], made: [] })
    const tidy = (w: 'pouch' | 'made') => { c[w] = c[w].filter(p => p.qty > 0) }
    return {
      tools: c.tools, known: c.known,
      list: w => c[w],
      add(w, id, n) { const l = c[w].find(p => p.item === id); if (l) l.qty += n; else c[w].push({ item: id, qty: n }); tidy(w); touch() },
      set(w, id, qty) { const l = c[w].find(p => p.item === id); if (l) l.qty = qty; tidy(w); touch() },
      setTools(t) { c.tools = t; touch() },
      setKnown(k) { c.known = k; touch() },
    }
  }
  const raw = pc.fields.sheet
  const inv = raw?.inventory ?? []
  const wanted = (w: 'pouch' | 'made', id: Id) => (w === 'pouch') === isIngredient(id)
  const edit = (fn: (s: CharacterSheet) => void) => { const s = sheetToEdit(pc); fn(s); s.inventory = s.inventory.filter(l => !l.item || l.qty > 0); changed(pc) }
  const crafting = () => (sheetToEdit(pc).crafting ??= { known: [] })
  return {
    // The tools are the character's tool proficiencies: typed ones and those their class, background, species and feats give.
    tools: profsOf(pc, sheetOrBlank(pc)).tools, known: raw?.crafting?.known ?? [],
    // The pouch is the ingredients in the inventory; "crafted" is everything else made from a recipe.
    list: w => inv.filter(l => l.item && wanted(w, l.item) && (w === 'pouch' || (get(l.item)?.fields.recipe)?.length)).map(l => ({ item: l.item!, qty: l.qty })),
    add(_w, id, n) { edit(s => stackItem(s, id, n)) },
    set(_w, id, qty) { edit(s => { const l = s.inventory.find(x => x.item === id); if (l) l.qty = qty }) },
    setTools(t) { profsToEdit(sheetToEdit(pc)).tools = t; changed(pc) },
    setKnown(k) { crafting().known = k; touch() },
  }
}
