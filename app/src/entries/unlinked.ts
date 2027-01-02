// Unlinked mentions: entries whose text names an entry (by its name or an alias, any case, whole words) without
// linking it. Found in the background, a few entries at a time, so the page stays responsive; linking turns every
// plain mention in that entry into [[id|the words as written]].
import type { Entry, Id } from '../model/types'
import { entries, hiddenFromPlayers, playerMode } from '../data/store'
import { plainMarkdown } from '../app/search'
import { textWithLog } from '../model/text'
import { changed } from '../data/edit'
import { isShared } from '../sync/sync'

export interface UnlinkedMention { id: Id; count: number; before: string; words: string; after: string }

/** An entry's name and aliases worth looking for (three letters or more), longest first. */
function termsOf(e: Entry): string[] {
  const seen = new Set<string>(), out: string[] = []
  for (const t of [e.name, ...(e.aliases ?? [])]) {
    const s = t.trim()
    if (s.length >= 3 && !seen.has(s.toLowerCase())) { seen.add(s.toLowerCase()); out.push(s) }
  }
  return out.sort((a, b) => b.length - a.length)
}
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')
/** Whole words, any case: no letter, digit or underscore right before or after. */
const wordsRe = (terms: string[]) => new RegExp(`(?<![\\p{L}\\p{N}_])(?:${terms.map(esc).join('|')})(?![\\p{L}\\p{N}_])`, 'giu')

/** What in a text isn't plain prose: links, pictures, code, web addresses, HTML tags, callout markers. */
const NOT_PROSE = /\[\[[^\]]*\]\]|\+\+https?:\/\/(?:(?!\+\+)[^\n])*\+\+|!?\[[^\]\n]*\]\([^)\n]*\)|```[\s\S]*?```|`[^`\n]*`|https?:\/\/\S+|<[^>\n]+>|\[![^\]\n]*\]/g

/** How to look for one entry's mentions: its words, and the longer names that contain them (they mean another entry). */
export interface Finder { id: Id; re: RegExp; longer: RegExp | null }
export function finderFor(target: Entry): Finder | null {
  const terms = termsOf(target)
  if (!terms.length) return null
  const re = wordsRe(terms)
  // "Shadow Varaz" names another entry, not Varaz: such longer names are left out
  const longer = new Set<string>()
  for (const e of entries.value) {
    if (e.id === target.id) continue
    for (const t of termsOf(e)) if (t.length > Math.min(...terms.map(x => x.length)) && new RegExp(re.source, 'iu').test(t) && !terms.some(x => x.toLowerCase() === t.toLowerCase())) longer.add(t)
  }
  return { id: target.id, re, longer: longer.size ? wordsRe([...longer]) : null }
}

/** The plain mentions in a text: where each starts and ends. */
function plainMentions(body: string, f: Finder): [number, number][] {
  const skip: [number, number][] = []
  for (const m of body.matchAll(NOT_PROSE)) skip.push([m.index!, m.index! + m[0].length])
  if (f.longer) for (const m of body.matchAll(f.longer)) skip.push([m.index!, m.index! + m[0].length])
  const out: [number, number][] = []
  for (const m of body.matchAll(f.re)) {
    const a = m.index!, b = a + m[0].length
    if (!skip.some(([s, e]) => a < e && b > s)) out.push([a, b])
  }
  return out
}

/** Whether this entry's text can be changed here (not the world's read-only copy, nor one shared by the GM). */
const editable = (e: Entry) => !hiddenFromPlayers(e) && !isShared(e)

/**
 * Find the entries that mention `target` without linking it, a slice at a time (`found` gets each as it's found).
 * Returns false when `stop()` said to stop on the way.
 */
export async function findUnlinked(target: Entry, found: (m: UnlinkedMention) => void, stop: () => boolean): Promise<boolean> {
  const f = finderFor(target)
  if (!f) return true
  const list = entries.value.filter(e => e.id !== target.id && textWithLog(e, playerMode.value) && editable(e))
  let t = performance.now()
  for (const e of list) {
    // a few milliseconds at a time, then let the page breathe
    if (performance.now() - t > 8) { await new Promise(r => setTimeout(r)); if (stop()) return false; t = performance.now() }
    const text = textWithLog(e, playerMode.value), ms = plainMentions(text, f)
    if (!ms.length) continue
    const [a, b] = ms[0]
    // the words around it as they read (no link brackets, headings or list marks), cut at whole words; the space next
    // to the mention stays
    const near = (s: string) => { const p = plainMarkdown(s).trim(); return p ? (/^\s/.test(s) ? ' ' : '') + p + (/\s$/.test(s) ? ' ' : '') : ' ' }
    const before = near(text.slice(Math.max(0, a - 60), a)).replace(/^\S*\s/, '…')
    const after = near(text.slice(b, b + 60)).replace(/\s\S*$/, '…')
    found({ id: e.id, count: ms.length, before, words: text.slice(a, b), after })
  }
  return true
}

/** Turn every plain mention of `target` in `e`'s text into a link that keeps its words. Returns how many. */
export function linkMentions(e: Entry, target: Entry): number {
  const f = finderFor(target)
  if (!f || !editable(e)) return 0
  const body = linkIn(e.body, f, target.id)
  const log = e.type === 'session' && !playerMode.value && e.fields.log ? linkIn(e.fields.log, f, target.id) : null
  if (body.n) e.body = body.text
  if (log?.n) e.fields.log = log.text
  const n = body.n + (log?.n ?? 0)
  if (n) changed(e)
  return n
}
/** A text with its plain mentions as links that keep their words, and how many there were. */
function linkIn(text: string, f: Finder, id: Id): { text: string; n: number } {
  const ms = plainMentions(text, f)
  let body = text
  for (const [a, b] of [...ms].reverse()) {
    // inside a table row the | between id and words is escaped, or it would split the cell
    const lineStart = body.lastIndexOf('\n', a - 1) + 1
    const inTable = body.slice(lineStart, a).trimStart().startsWith('|')
    body = `${body.slice(0, a)}[[${id}${inTable ? '\\|' : '|'}${body.slice(a, b)}]]${body.slice(b)}`
  }
  return { text: body, n: ms.length }
}
