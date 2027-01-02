// Music, stored as plain web links: a session's and an encounter's list (the `music` field) and the links in any text
// (++address|name++). Reading a pasted link, what a link without a name is called, and finding those in a text.
import { textWithLog } from '../model/text'
import type { Entry, MusicLink } from '../model/types'

/** The web link in what was pasted ("youtu.be/…" gets its https); null when it isn't one. */
export function cleanLink(text: string): string | null {
  const s = text.trim()
  if (!s || /\s/.test(s)) return null
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s}`)
    return /^https?:$/.test(u.protocol) && u.hostname.includes('.') ? u.href : null
  } catch { return null }
}
/** What to call a link: its name, else its address without the noise. */
export const linkName = (l: MusicLink) => l.name || l.url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')

// ---- music links in a text: ++https://…++ or ++https://…|Tavern++ (in a table's cell the bar is "\|") ----
/** What may be one: group 1 the address, group 2 the name. Only with a web address in it (readMusic says so), so
 * "C++" and a stray "++" stay words. */
export const MUSIC = /\+\+((?:(?!\+\+)[^\s|\\])+)(?:\\?\|((?:(?!\+\+)[^\n])*))?\+\+/g
/** A match of MUSIC as a link, or null when it isn't one. */
export function readMusic(m: RegExpMatchArray | RegExpExecArray): MusicLink | null {
  const url = cleanLink(m[1])
  return url ? { url, ...(m[2]?.trim() ? { name: m[2].trim() } : {}) } : null
}
/** The music link starting right at `pos`, and how long it is. */
export function musicAt(text: string, pos: number): { link: MusicLink; length: number } | null {
  if (!text.startsWith('++', pos)) return null
  const re = new RegExp(MUSIC.source, 'y')
  re.lastIndex = pos
  const m = re.exec(text), link = m && readMusic(m)
  return m && link ? { link, length: m[0].length } : null
}
/** A link as it's written in a text (a bar or ++ in its name would end it early). */
export const musicMark = (l: MusicLink) => `++${l.url.replace(/\|/g, '%7C').replace(/\+\+/g, '%2B%2B')}${l.name ? `|${l.name.replace(/\|/g, '/').replace(/\+\++/g, '+')}` : ''}++`
/** A text with its music links as their names (search, excerpts). */
export const musicAsWords = (text: string) => (text.includes('++') ? text.replace(MUSIC, (all, url, name) => { const l = readMusic([all, url, name] as unknown as RegExpMatchArray); return l ? linkName(l) : all }) : text)

/** Every music link the entries hold (the lists of sessions and encounters, and their texts), each address once: with
 * its name if any of them names it, the entries changed last first. */
export function musicIn(entries: Iterable<Entry>): MusicLink[] {
  const out = new Map<string, MusicLink>()
  const add = (l: MusicLink) => { const had = out.get(l.url); if (!had) out.set(l.url, { ...l }); else if (!had.name && l.name) had.name = l.name }
  for (const e of [...entries].sort((a, b) => (b.updated ?? '').localeCompare(a.updated ?? ''))) {
    for (const l of e.fields.music ?? []) add(l)
    const text = textWithLog(e, false)
    if (text?.includes('++')) for (const m of text.matchAll(MUSIC)) { const l = readMusic(m); if (l) add(l) }
  }
  return [...out.values()]
}
