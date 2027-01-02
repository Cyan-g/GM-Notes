// What a text being written shows rendered (components/edit/live): the marks a line's bold, italic, links and music
// links are written with, and the text's headings with what each holds. Pure: no DOM and no editor here.
import { secretLines } from '../model/text'
import { linkName, musicAt } from '../world/musicLinks'

/** A piece of a line that reads differently from how it's written. Positions are offsets in the whole text. */
export interface LiveSpan {
  from: number; to: number
  kind: 'bold' | 'italic' | 'both' | 'strike' | 'code' | 'web' | 'entry' | 'music'
  /** The marks left out while the caret is elsewhere. */
  hide: [number, number][]
  /** Shown instead of the whole piece (an entry's link: what's between its brackets; a music link: its name). */
  inner?: string
}
/** One per alternative: `code`, [[entry]], ![picture](…) (left as written), [text](address), bare address, *…*, _…_, ~~…~~. */
const PIECE = new RegExp([
  /(?<!`)(`+)(?!`)([^\n]*?[^`\n])\1(?!`)/, /\[\[([^\]\n]+)\]\]/, /!\[[^\]\n]*\]\([^)\n]*\)/, /\[([^\]\n]+)\]\([^)\n]+\)/, /https?:\/\/[^\s<>()[\]]+/,
  /(?<!\\)(?<star>\*{1,3})(?![*\s])(.+?)(?<![*\s\\])\k<star>(?!\*)/, /(?<![\w\\])(?<low>_{1,3})(?![_\s])(.+?)(?<![_\s\\])\k<low>(?!\w)/, /(?<!\\)~~(?!\s)(.+?)(?<!\s)~~/,
].map(r => r.source).join('|'), 'g')
const EMPHASIS = ['italic', 'bold', 'both'] as const

/** The pieces of one line (or part of one) starting at `at` in the text; those inside bold or italic too. */
export function lineSpans(line: string, at = 0): LiveSpan[] {
  const out: LiveSpan[] = []
  const wrap = (kind: LiveSpan['kind'], i: number, len: number, mark: number, inner: string | null) => {
    const from = at + i, to = from + len
    out.push({ from, to, kind, hide: [[from, from + mark], [to - mark, to]] })
    if (inner != null) out.push(...lineSpans(inner, from + mark))
  }
  // music links first: an address in one holds marks of its own
  const music: [number, number][] = []
  for (let i = line.indexOf('++'); i >= 0; i = line.indexOf('++', i)) {
    const m = musicAt(line, i)
    if (!m) { i += 1; continue }
    out.push({ from: at + i, to: at + i + m.length, kind: 'music', hide: [], inner: linkName(m.link) })
    music.push([i, i + m.length])
    i += m.length
  }
  const text = music.reduce((s, [a, b]) => s.slice(0, a) + ' '.repeat(b - a) + s.slice(b), line)
  for (const m of text.matchAll(PIECE)) {
    const i = m.index, len = m[0].length
    if (m[1]) wrap('code', i, len, m[1].length, null)
    else if (m[3]) out.push({ from: at + i, to: at + i + len, kind: 'entry', hide: [], inner: m[3] })
    else if (m[4]) out.push({ from: at + i, to: at + i + len, kind: 'web', hide: [[at + i, at + i + 1], [at + i + 1 + m[4].length, at + i + len]] })
    else if (m[5]) wrap(EMPHASIS[m[5].length - 1], i, len, m[5].length, m[6])
    else if (m[7]) wrap(EMPHASIS[m[7].length - 1], i, len, m[7].length, m[8])
    else if (m[9]) wrap('strike', i, len, 2, m[9])
    else if (m[0].startsWith('http')) out.push({ from: at + i, to: at + i + len, kind: 'web', hide: [] })
  }
  return out.sort((a, b) => a.from - b.from || b.to - a.to)
}

export interface Heading {
  /** Its line's start and end, and where its words start (after the # marks). */
  from: number; end: number; words: number
  level: number
  /** Where what it holds ends: the line before the next heading of its level or higher. */
  to: number
  /** It can fold: a heading at the text's top level (not in a GM-only block or indented) with something under it. */
  folds: boolean
  /** Its name for the folds kept (entry/headingFold.ts): its text as written, and which of that name it is. */
  text: string; n: number
}
export interface Outline {
  headings: Heading[]
  /** The line numbers (from 0) in a GM-only block, and in fenced code (nothing is rendered there). */
  secret: Set<number>; code: Set<number>
}
const HEADING = /^([ \t]*)(#{1,6})[ \t]+(?=\S)/

/** The headings of a text (\n line ends), and its lines in GM-only blocks and code. */
export function outlineOf(text: string): Outline {
  const lines = text.split('\n'), headings: Heading[] = [], secret = new Set<number>(), code = new Set<number>()
  if (text.includes(':::')) secretLines(text).forEach((s, i) => { if (s) secret.add(i) })
  const top: Heading[] = [], names = new Map<string, number>()
  let at = 0, fence = ''
  lines.forEach((l, i) => {
    const f = /^\s*(`{3,}|~{3,})/.exec(l)?.[1]
    if (fence) { code.add(i); if (f && f[0] === fence[0] && f.length >= fence.length && !l.trim().slice(f.length)) fence = '' }
    else if (f) { code.add(i); fence = f }
    else {
      const m = HEADING.exec(l)
      if (m) {
        const own = l.slice(m[0].length).replace(/[ \t]+#+[ \t]*$/, '').trim()
        const h: Heading = { from: at, end: at + l.length, words: at + m[0].length, level: m[2].length, to: text.length, folds: false, text: own, n: 0 }
        if (!secret.has(i) && m[1].replace(/\t/g, '    ').length < 4) {
          h.n = names.get(own) ?? 0
          names.set(own, h.n + 1)
          top.push(h)
        }
        headings.push(h)
      }
    }
    at += l.length + 1
  })
  top.forEach((h, k) => {
    const next = top.slice(k + 1).find(x => x.level <= h.level)
    if (next) h.to = next.from - 1
    h.folds = h.to > h.end && !!text.slice(h.end, h.to).trim()
  })
  return { headings, secret, code }
}
