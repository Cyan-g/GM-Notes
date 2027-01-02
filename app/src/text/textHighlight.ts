// Links and secrets in text being written, as LinkTextarea draws them behind the text: [[entry]] links (missing ones
// apart), ++music++ links, web links ([text](https://…) and bare addresses) and :::secret blocks; and what the link at the caret is.
import { get } from '../data/store'
import { entryByName } from '../entries/lookup'
import { SECRET_BLOCK } from '../model/text'
import { TYPES } from '../model/schema'
import type { Entry } from '../model/types'
import { linkName, MUSIC, musicAt } from '../world/musicLinks'

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
/** [[id]] or [[id|label]]; ++address|name++; [text](url), not a picture's ![](…); a bare web address (not the full stop after it). */
const LINK = new RegExp(`${/\[\[([^\]\n]*)\]\]/.source}|${MUSIC.source}|${/(?<!!)\[[^\]\n]*\]\((?:https?:\/\/|mailto:)[^)\s]*\)|https?:\/\/[^\s<>()[\]]*[^\s<>()[\].,;:!?'\x22]/.source}`, 'g')

/** The entry an [[…]] link's inside points to: its id (as the [[ suggestions write it), else a name typed by hand. */
export function linkTarget(inner: string): Entry | undefined {
  const id = inner.split(/\\?\|/)[0].trim()
  return id ? get(id) ?? entryByName(id) : undefined
}

function inline(s: string): string {
  let out = '', last = 0
  for (const m of s.matchAll(LINK)) {
    out += esc(s.slice(last, m.index))
    if (m[0].startsWith('++') && !musicAt(m[0], 0)) { out += esc(m[0]); last = m.index! + m[0].length; continue } // (++ around other words)
    const cls = m[1] != null ? (linkTarget(m[1]) ? 'lt-link' : 'lt-link missing') : 'lt-web'
    out += `<span class="${cls}">${esc(m[0])}</span>`
    last = m.index! + m[0].length
  }
  return out + esc(s.slice(last))
}

/** The text as HTML with its links and secret blocks marked (the same characters, so it lines up with the textarea). */
export function highlightHtml(text: string): string {
  let out = '', last = 0
  for (const m of text.matchAll(SECRET_BLOCK)) {
    out += inline(text.slice(last, m.index))
    out += `<span class="lt-secret">${inline(m[0])}</span>`
    last = m.index! + m[0].length
  }
  out += inline(text.slice(last))
  // a last empty line still takes its height
  return text.endsWith('\n') || !text ? out + ' ' : out
}

/** The link the caret is in (or right after): an entry link with its entry (none: points to nothing), or a web link. */
export function linkAt(text: string, pos: number): { entry: true; inner: string; e?: Entry } | { entry: false; url: string } | undefined {
  if (pos < 0) return undefined
  for (const m of text.matchAll(LINK)) {
    const a = m.index!, b = a + m[0].length
    if (a > pos) break
    if (pos > b || pos === a) continue
    if (m[1] != null) return { entry: true, inner: m[1], e: linkTarget(m[1]) }
    const music = musicAt(m[0], 0)
    if (music) return { entry: false, url: `${music.link.name ? `♪ ${linkName(music.link)} · ` : '♪ '}${music.link.url}` }
    return { entry: false, url: m[0].match(/\((\S+)\)$/)?.[1] ?? m[0] }
  }
  return undefined
}
/** Where the link at the caret goes, in a few words (the small line in a writing box's corner). */
export interface LinkHint { text: string; missing: boolean }
export function linkHint(text: string, pos: number): LinkHint | undefined {
  const l = linkAt(text, pos)
  if (!l) return undefined
  if (!l.entry) return { text: `→ ${l.url}`, missing: false }
  return l.e ? { text: `→ ${l.e.name} · ${TYPES[l.e.type]?.label ?? l.e.type}`, missing: false } : { text: `No entry “${l.inner.split('|')[0].trim()}”`, missing: true }
}
