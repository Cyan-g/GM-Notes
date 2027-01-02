// Text helpers shared by the app and the seed script: names for matching, ids made from names, and the GM-only
// (:::secret) blocks of an entry's text, and JSON that compares equal whatever the key order. Pure: nothing here reads
// the database.

/**
 * A name for matching, so the same name written another way still matches: no accents, lower case, no apostrophes,
 * other punctuation and spaces dropped ("Mariner's Armor" = "marinersarmor"). With `sep` the words stay apart
 * instead ("mariners armor"), for matching word by word.
 */
export const norm = (s: string, sep = '') => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/['\u2019\u2018`\u00b4]/g, '').replace(/[^a-z0-9]+/g, sep).trim()

/**
 * An id made from a name: no accents, lower case, no apostrophes, words joined by hyphens ("Mariner's Armor" →
 * "mariners-armor"); "entry" for a name with nothing left. Stored ids come from it, so it must not change.
 */
export const slug = (s: string) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'entry'

/**
 * A GM-only block, the one definition the page, the editor, search, export and session carry-over all use:
 * ":::secret" on a line of its own (spaces or tabs before it count too), then the text, then ":::" on a line of its
 * own (also when indented). A block that is never closed runs to the end of the text: better hidden than shown.
 * Group 1 is the text inside with its first line break in front; group 2 is set when the block was closed.
 */
// (only spaces after the markers: a \s* there would eat the next line's break and glue what follows to the block)
export const SECRET_BLOCK = /^[ \t]*:::secret[ \t]*(?=\r?$)([\s\S]*?)(?:(\r?\n[ \t]*:::[ \t]*)(?=\r?$)|(?![\s\S]))/gm
/** A text with each GM-only block replaced by what `fn` makes of the text inside it. */
export const replaceSecrets = (text: string, fn: (inner: string) => string) =>
  text.replace(SECRET_BLOCK, (_all, inner: string) => fn(inner.replace(/^\r?\n/, '')))
/** A text without its GM-only blocks. */
export const stripSecrets = (text: string) => text.replace(SECRET_BLOCK, '')
/** Whether a text has a GM-only block. */
export const hasSecrets = (text: string) => new RegExp(SECRET_BLOCK.source, 'm').test(text)
/** For each line of a text, whether it opens a GM-only block, is inside one, or closes it (undefined: outside). */
export function secretLines(text: string): ('open' | 'in' | 'close' | undefined)[] {
  const out: ('open' | 'in' | 'close' | undefined)[] = new Array(text.split('\n').length).fill(undefined)
  for (const m of text.matchAll(SECRET_BLOCK)) {
    const first = text.slice(0, m.index).split('\n').length - 1, n = m[0].split('\n').length
    for (let i = 0; i < n; i++) out[first + i] = i === 0 ? 'open' : m[2] != null && i === n - 1 ? 'close' : 'in'
  }
  return out
}
/** An entry's text with a session's log (noted while playing) before it: what searches and looks for links read. The
 * log is the GM's alone: for a player only the text. */
export const textWithLog = (e: { body: string; fields: object }, player: boolean) => {
  const log = player ? undefined : (e.fields as { log?: unknown }).log
  return typeof log === 'string' && log.trim() ? `${log}\n\n${e.body}` : e.body
}
/** A text without its closing source line ("*Source: System Reference Document 5.2.1 (CC BY 4.0).*"), for short
 * descriptions in cards and pickers (the entry's page keeps it). */
export const stripSource = (text: unknown) => String(text ?? '').replace(/\s*\*?Source:[^*\n]*\*?\s*$/i, '').trim()

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
/** JSON with sorted keys, to tell whether two things are the same. */
export const stable = (v: unknown) => JSON.stringify(v, (_k, x) => (isObj(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : x))
