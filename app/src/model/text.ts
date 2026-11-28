// Text helpers shared by the app and the seed script: names for matching, ids made from names, and the DM-only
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

/** A DM-only block: ":::secret" on a line of its own, then the text (captured), then ":::" on a line of its own. */
// (only spaces after the markers: a \s* there would eat the next line's break and glue what follows to the block)
export const SECRET_BLOCK = /^:::secret[ \t]*\r?\n([\s\S]*?)\r?\n:::[ \t]*(?=\r?$)/gm
/** A text without its DM-only blocks. */
export const stripSecrets = (text: string) => text.replace(SECRET_BLOCK, '')
/** Whether a text has a DM-only block. */
export const hasSecrets = (text: string) => /^:::secret/m.test(text)
/** A text without its closing source line ("*Source: System Reference Document 5.2.1 (CC BY 4.0).*"), for short
 * descriptions in cards and pickers (the entry's page keeps it). */
export const stripSource = (text: unknown) => String(text ?? '').replace(/\s*\*?Source:[^*\n]*\*?\s*$/i, '').trim()

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
/** JSON with sorted keys, to tell whether two things are the same. */
export const stable = (v: unknown) => JSON.stringify(v, (_k, x) => (isObj(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : x))
