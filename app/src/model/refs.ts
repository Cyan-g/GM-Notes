// Every place an entry points at another entry, in one walk: ref and refs fields, recipe and stock lines, map pins,
// encounter lines, a stat block's spells, required races, a background's and a class's starting
// equipment, the classes of a character's class lines and of spell lists and requirements, a character sheet's inventory, spellbook, active and concentrated spells, recipes, tools, companions
// and renown, an item's spells, a species trait's spells and tools, and [[links]] in the text and longtext fields.
// Sharing uses it both to follow what an entry needs and to rewrite the ids when it lands in another world.
import type { CharacterSheet, ClassBasics, Entry, Id, ItemSpell, Requirements, Statblock, Trait, TraitOption } from './types'
import { TYPES } from './schema'

/** The id to use instead, or null to drop the reference. */
export type RefMap = (id: Id) => Id | null

export const LINK = /\[\[([^\]|\\]+)((?:\\?\|)[^\]]*)?\]\]/g

/**
 * Rewrite every reference of an entry in place (pass a copy). A dropped reference is removed, or becomes plain
 * words where there are some to keep (a pin's label, an inventory line's name, a link's text). Returns the fields
 * that lost something; a character sheet is never listed (it keeps the words for what it lost).
 */
export function mapRefs(e: Entry, to: RefMap, word: (id: Id) => string = id => id, text = true): Set<string> {
  const cut = new Set<string>()
  // a class id where it filters or names a class: renamed, kept as it is when dropped (a class the other side lacks)
  const cls = (id: Id) => to(id) ?? id
  const classIds = (l: unknown) => (Array.isArray(l) ? [...new Set(l.map(x => (typeof x === 'string' ? cls(x) : x)))] : l) as Id[] | undefined
  const f = e.fields as Record<string, unknown>
  for (const def of TYPES[e.type]?.fields ?? []) {
    const v = f[def.key]
    if (v == null) continue
    switch (def.kind) {
      case 'ref': {
        if (typeof v !== 'string') break
        const n = to(v)
        if (n == null) { delete f[def.key]; cut.add(def.key) } else f[def.key] = n
        break
      }
      case 'refs': {
        if (!Array.isArray(v)) break
        const n = v.map(x => (typeof x === 'string' ? to(x) : null))
        if (n.some(x => x == null)) cut.add(def.key)
        const kept = n.filter((x): x is Id => x != null)
        if (kept.length) f[def.key] = kept; else delete f[def.key]
        break
      }
      case 'recipe': case 'stock': {
        if (!Array.isArray(v)) break
        const kept = (v as { item?: Id }[]).flatMap(l => { const n = l.item ? to(l.item) : null; return n == null ? [] : [{ ...l, item: n }] })
        if (kept.length < v.length) cut.add(def.key)
        f[def.key] = kept
        break
      }
      case 'equipment': {
        const eq = v as { items?: { item?: Id; name?: string }[] }
        if (!Array.isArray(eq.items)) break
        eq.items = eq.items.map(l => equipmentLine(l, to, word))
        break
      }
      case 'combatants': {
        if (!Array.isArray(v)) break
        f[def.key] = (v as { creature?: Id; name?: string }[]).map(l => {
          if (!l.creature) return l
          const n = to(l.creature)
          if (n != null) return { ...l, creature: n }
          cut.add(def.key)
          const { creature, ...rest } = l
          return { ...rest, name: rest.name ?? word(creature) }
        })
        break
      }
      case 'pins': {
        if (!Array.isArray(v)) break
        f[def.key] = (v as { entry?: Id; label?: string }[]).map(p => {
          if (!p.entry) return p
          const n = to(p.entry)
          if (n != null) return { ...p, entry: n }
          cut.add(def.key)
          const { entry, ...rest } = p
          return { ...rest, label: rest.label || word(entry) }
        })
        break
      }
      case 'sheet': mapSheet(v as CharacterSheet, to, word); break
      case 'itemSpells': {
        if (!Array.isArray(v)) break
        const l = (v as ItemSpell[]).flatMap(x => { const n = to(x.spell); return n == null ? [] : [{ ...x, spell: n }] })
        if (l.length < v.length) cut.add(def.key)
        f[def.key] = l
        break
      }
      case 'speciesTraits': {
        if (!Array.isArray(v)) break
        let lost = false
        const choiceClasses = <C extends { spell?: { classes?: Id[] } }>(c: C): C => (c.spell?.classes ? { ...c, spell: { ...c.spell, classes: classIds(c.spell.classes) } } : c)
        const part = <T extends TraitOption>(t: T): T => {
          const spells = t.spells?.flatMap(x => { const n = to(x.spell); return n == null ? [] : [{ ...x, spell: n, ...(x.swap?.classes ? { swap: { ...x.swap, classes: classIds(x.swap.classes) } } : {}) }] })
          const grants = t.grants?.flatMap(g => { if (g.kind !== 'tool') return [g]; const n = to(g.id); return n == null ? [] : [{ ...g, id: n }] })
          if ((spells?.length ?? 0) < (t.spells?.length ?? 0) || (grants?.length ?? 0) < (t.grants?.length ?? 0)) lost = true
          // The tool choices that come with an option pick among Tool items, like a trait's own.
          const choices = t.choices?.map(c => choiceClasses(c.kind === 'tool' && c.among ? { ...c, among: c.among.flatMap(id => { const n = to(id); return n == null ? [] : [n] }) } : c))
          return { ...t, ...(t.spells ? { spells } : {}), ...(t.grants ? { grants } : {}), ...(t.choices ? { choices } : {}) }
        }
        f[def.key] = (v as Trait[]).map(t => {
          const x = part(t)
          if (x.spellLists) x.spellLists = classIds(x.spellLists)
          if (x.choice) x.choice = choiceClasses(x.choice)
          if (x.choice?.options) x.choice = { ...x.choice, options: x.choice.options.map(part) }
          if (x.choice?.kind === 'tool' && x.choice.among) x.choice = { ...x.choice, among: x.choice.among.flatMap(id => { const n = to(id); return n == null ? [] : [n] }) }
          return x
        })
        if (lost) cut.add(def.key)
        break
      }
      case 'classes': {
        if (!Array.isArray(v)) break
        f[def.key] = (v as { class?: Id; subclass?: Id }[]).map(l => {
          const c = typeof l.class === 'string' ? { ...l, class: cls(l.class) } : l
          if (!c.subclass) return c
          const n = to(c.subclass)
          if (n != null) return { ...c, subclass: n }
          cut.add(def.key)
          const { subclass, ...rest } = c
          return rest
        })
        break
      }
      case 'stats': {
        // The spells each preset's block casts.
        if (!v || typeof v !== 'object') break
        for (const sb of Object.values(v as Record<string, Statblock>)) {
          if (!sb || typeof sb !== 'object' || !Array.isArray(sb.spellcasting?.lists)) continue
          sb.spellcasting.lists = sb.spellcasting.lists.map(l => {
            if (!Array.isArray(l.spells)) return l
            const spells = l.spells.flatMap(id => { const n = to(id); return n == null ? [] : [n] })
            if (spells.length < l.spells.length) cut.add(def.key)
            return { ...l, spells }
          })
        }
        break
      }
      case 'requires': {
        // The races and classes it asks for; the rest is names and numbers.
        const r = v as Requirements
        if (Array.isArray(r.classes)) r.classes = classIds(r.classes)
        if (!Array.isArray(r.races)) break
        const races = r.races.flatMap(id => { const n = typeof id === 'string' ? to(id) : null; return n == null ? [] : [n] })
        if (races.length < r.races.length) cut.add(def.key)
        if (races.length) r.races = races; else delete r.races
        break
      }
      case 'classBasics': {
        // Its starting equipment options, each like a background's equipment: a lost item keeps its name; and the entry
        // a check caster's natural 1 points at (dropped when it doesn't come along).
        const b = v as ClassBasics
        if (b.mishap) { const n = to(b.mishap); if (n == null) { delete b.mishap; cut.add(def.key) } else b.mishap = n }
        if (!Array.isArray(b.equipment)) break
        b.equipment = b.equipment.map(eq => (Array.isArray(eq.items) ? { ...eq, items: eq.items.map(l => equipmentLine(l, to, word)) } : eq))
        break
      }
    }
  }
  if (text) {
    // the links in the text and in every longtext field (rendered as markdown too): a dropped one keeps its words
    const relink = (s: string) => s.replace(LINK, (all, ref: string, label?: string) => {
      const n = to(ref.trim())
      if (n == null) return label ? label.replace(/^\\?\|/, '') : word(ref.trim())
      return n === ref.trim() ? all : `[[${n}${label ?? ''}]]`
    })
    e.body = relink(e.body ?? '')
    for (const def of TYPES[e.type]?.fields ?? []) if (def.kind === 'longtext' && typeof f[def.key] === 'string') f[def.key] = relink(f[def.key] as string)
  }
  return cut
}

/**
 * A text with its [[links]] written by name pointing at the entry's id instead, as the renderer would find it:
 * [[Aldric the Bold]] becomes [[aldric-the-bold|Aldric the Bold]] (the words as written stay as the label; in a table
 * row the bar is escaped, \|), [[Aldric the Bold|the old man]] becomes [[aldric-the-bold|the old man]]. A link that is
 * already an id (`isId`), or whose name finds no entry (`byName`), is left as it is. Every save does this, so what
 * follows links (linked from, export, rename) only needs ids. `keep`: a link left as written (the one being typed).
 */
export function nameLinksToIds(text: string, isId: (s: string) => boolean, byName: (name: string) => Id | undefined, keep?: (link: string) => boolean): string {
  if (!text.includes('[[')) return text
  return text.replace(LINK, (all, ref: string, label: string | undefined, at: number) => {
    const name = ref.trim()
    if (!name || isId(name) || keep?.(all)) return all
    const id = byName(name)
    if (!id) return all
    if (label) return `[[${id}${label}]]`
    const inTable = /^\s*\|/.test(text.slice(text.lastIndexOf('\n', at) + 1, at))
    return `[[${id}${inTable ? '\\|' : '|'}${name}]]`
  })
}

function mapSheet(s: CharacterSheet, to: RefMap, word: (id: Id) => string) {
  if (!s || typeof s !== 'object') return
  const ids = (a: unknown) => (Array.isArray(a) ? a.flatMap(x => { const n = typeof x === 'string' ? to(x) : null; return n == null ? [] : [n] }) : a)
  const lines = (list: CharacterSheet['inventory']) => list.map(l => {
    if (!l.item) return l
    const n = to(l.item)
    if (n != null) return { ...l, item: n }
    const { item, ...rest } = l
    return { ...rest, name: rest.name ?? word(item) }
  })
  if (Array.isArray(s.inventory)) s.inventory = lines(s.inventory)
  if (Array.isArray(s.treasury)) s.treasury = lines(s.treasury)
  if (s.spellbook) for (const k of ['known', 'prepared', 'always'] as const) s.spellbook[k] = ids(s.spellbook[k]) as Id[]
  if (s.crafting) s.crafting.known = ids(s.crafting.known) as Id[]
  if (s.proficiencies) s.proficiencies.tools = ids(s.proficiencies.tools) as Id[]
  if (Array.isArray(s.activeSpells)) s.activeSpells = ids(s.activeSpells) as Id[]
  if (s.concentrating) {
    const n = to(s.concentrating)
    if (n != null) s.concentrating = n; else delete s.concentrating
  }
  // A companion is its creature's statblock with a name: without the creature there is nothing left to show.
  if (Array.isArray(s.companions)) s.companions = s.companions.flatMap(c => {
    const n = c.creature ? to(c.creature) : null
    if (n == null) return []
    // a summon's spell: without it, it stays as a plain companion
    const sp = c.summon?.spell ? to(c.summon.spell) : null
    const { summon, ...rest } = c
    return [summon && sp != null ? { ...rest, creature: n, summon: { ...summon, spell: sp } } : { ...rest, creature: n }]
  })
  if (s.renown && typeof s.renown === 'object') {
    const renown: Record<Id, number> = {}
    for (const [id, v] of Object.entries(s.renown)) { const n = to(id); if (n != null) renown[n] = v }
    s.renown = renown
  }
  // The species picks and swaps are left as they are: they hold entry ids (feats, spells, tools) and option ids or
  // skill names alike, and only the trait they belong to says which, so they can't be told apart here.
}

/** An equipment line with its item renamed, or, when the item is dropped, with the item's name in its place. */
function equipmentLine<L extends { item?: Id; name?: string }>(l: L, to: RefMap, word: (id: Id) => string): L {
  if (!l.item) return l
  const n = to(l.item)
  if (n != null) return { ...l, item: n }
  const { item, ...rest } = l
  return { ...rest, name: rest.name ?? word(item) } as L
}

/** The entries an entry points at (with or without the [[links]] in its text and longtext fields). */
export function refsOf(e: Entry, text = true): Id[] {
  const out = new Set<Id>()
  mapRefs(JSON.parse(JSON.stringify(e)), id => { out.add(id); return id }, undefined, text)
  return [...out]
}
