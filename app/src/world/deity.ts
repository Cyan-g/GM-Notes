// Deities: the cleric domain subclasses their domains point to, the places their realm and plane name, the holidays
// that are their holy days and the subclasses they're patrons of. What their text names but doesn't link yet is in
// textLinks.ts.
import { srdOf } from '../character/classRules'
import type { Entry } from '../model/types'
import { byType, db } from '../data/store'
import { entryNamed } from '../entries/lookup'

export { ALIGNMENTS } from '../model/dnd'

/** The world's subclass for a cleric domain ("Life" → Life Domain), if there is one. */
export function domainSubclass(domain: string): Entry | undefined {
  const n = domain.trim().toLowerCase()
  return (byType.value.get('subclass') ?? []).find(s => { const m = s.name.toLowerCase(); return m === `${n} domain` || m === n && srdOf(String(s.fields.class ?? '')) === 'Cleric' })
}
/** A place of that name (a realm or a plane written as text). */
export const placeNamed = (name?: string) => entryNamed('place', name, { aliases: true })
/** The calendar's holidays, for picking holy days. */
export const holidays = () => db().meta.calendar.holidays ?? []
/** An alignment as its initials ("Lawful Good" → "LG", "Neutral" → "N", "True Neutral" → "N"). */
const alignKey = (a: string) => { const w = a.trim().toLowerCase().replace(/^true\s+/, ''); return /^[lncge]{1,2}$/.test(w) ? w.toUpperCase() : w.split(/[\s-]+/).filter(Boolean).map(x => x[0].toUpperCase()).join('') }
/** Whether a deity's alignment goes with a character's: the same, or the character's one word its first ("Lawful" and
 * "LG"). A deity without one goes with any. */
export function alignmentFits(deity: string | undefined, pc: string | undefined): boolean {
  if (!deity?.trim() || !pc?.trim()) return true
  const a = alignKey(deity), b = alignKey(pc)
  return a === b || (b.length === 1 && a.startsWith(b)) || (a.length === 1 && b.startsWith(a))
}
/** The world's deities a character of that alignment can worship (all of them without one), by name. */
export const deitiesFitting = (alignment: string | undefined) => (byType.value.get('deity') ?? []).filter(e => alignmentFits(String(e.fields.alignment ?? ''), alignment)).sort((a, b) => a.name.localeCompare(b.name))
/** The deities a holiday is a holy day of. */
export const holidayGods = (name: string) => (byType.value.get('deity') ?? []).filter(d => ((d.fields.holyDays as string[] | undefined) ?? []).includes(name))
/** The deities that are patrons of a subclass. */
export const patronsOf = (subclass: string) => (byType.value.get('deity') ?? []).filter(d => ((d.fields.patronOf as string[] | undefined) ?? []).includes(subclass))
