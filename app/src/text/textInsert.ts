// Edits a writing box makes to its markdown text (Tab indents, the right-click menu's headings, dividers, tables and
// blocks): each gives the range of the text to replace, what goes there and where the selection lands afterwards, so the
// box can apply it as one typed edit (the browser's undo keeps working). Pure: no DOM here.

/** Replace text[from..to] with `text`; then select sel[0]..sel[1] (offsets in the whole new text). */
export interface TextEdit { from: number; to: number; text: string; sel: [number, number] }

const lineStart = (v: string, i: number) => v.lastIndexOf('\n', i - 1) + 1
const lineEnd = (v: string, i: number) => { const n = v.indexOf('\n', i); return n < 0 ? v.length : n }

/** Tab / Shift+Tab: the caret's line, or every line the selection touches, one level in (a tab) or out (a tab or up to
 *  4 spaces). A selection ending at a line's very start leaves that line alone; with several lines empty ones stay empty. */
export function indentLines(v: string, s: number, e: number, out = false): TextEdit | null {
  const from = lineStart(v, s)
  const to = lineEnd(v, e > s && v[e - 1] === '\n' ? e - 1 : e)
  const lines = v.slice(from, to).split('\n')
  const many = lines.length > 1
  let shiftFirst = 0, total = 0
  const next = lines.map((l, i) => {
    let n: string
    if (out) n = l.replace(/^(\t| {1,4})/, '')
    else n = many && !l.trim() ? l : '\t' + l
    if (i === 0) shiftFirst = n.length - l.length
    total += n.length - l.length
    return n
  })
  if (!total) return null
  const text = next.join('\n')
  // the caret moves with its line's text (never before the line's start)
  const ns = Math.max(from, s + shiftFirst), ne = many || e !== s ? Math.max(ns, e + total) : ns
  return { from, to, text, sel: [ns, ne] }
}

/** The caret's line made a heading of this level (its old # marks replaced; again at the same level: back to text). */
export function headingAt(v: string, pos: number, level: number): TextEdit {
  const from = lineStart(v, pos), to = lineEnd(v, pos)
  const line = v.slice(from, to)
  const m = line.match(/^(\s*)(#{1,6})[ \t]+/) ?? line.match(/^(\s*)(#{1,6})$/)
  const rest = m ? line.slice(m[0].length) : line.replace(/^\s+/, '')
  const marks = m && m[2].length === level ? '' : '#'.repeat(level) + ' '
  const text = marks + rest
  return { from, to, text, sel: [from + text.length, from + text.length] }
}

/** The caret's line, or every line the selection touches, made list items ("- ") or checklist items ("- [ ] "); list
 *  items become checklist items, lines that already are what's asked for (and empty lines among several) stay. */
export function listAt(v: string, s: number, e: number, task = false): TextEdit | null {
  const from = lineStart(v, s)
  const to = lineEnd(v, e > s && v[e - 1] === '\n' ? e - 1 : e)
  const lines = v.slice(from, to).split('\n')
  const many = lines.length > 1
  const next = lines.map(line => {
    if (many && !line.trim()) return line
    const m = line.match(/^(\s*)(?:[-*+][ \t]+(\[[ xX]\][ \t]*)?)?/)!
    if (m[0].trim() && (!task || m[2])) return line
    return m[1] + (task ? '- [ ] ' : '- ') + line.slice(m[0].length)
  })
  const text = next.join('\n')
  if (text === lines.join('\n')) return null
  return { from, to, text, sel: many ? [from, from + text.length] : [from + text.length, from + text.length] }
}

/** A block on lines of its own at the selection (a blank line before and after, as markdown needs), replacing what's
 *  selected; with nothing selected it goes after the caret's line (before it with the caret at the line's start), never
 *  splitting a line. `inner`: the part of `block` to select afterwards ([start, end] in it); else the caret goes after it. */
export function blockAt(v: string, s: number, e: number, block: string, inner?: [number, number]): TextEdit {
  if (s === e && s !== lineStart(v, s)) s = e = lineEnd(v, s)
  const before = v.slice(0, s), after = v.slice(e)
  const pre = !before ? '' : before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n'
  const post = !after ? '' : after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n'
  const at = s + pre.length
  const sel: [number, number] = inner ? [at + inner[0], at + inner[1]] : [at + block.length, at + block.length]
  return { from: s, to: e, text: pre + block + post, sel }
}

/** A GM-only block around the selected text (or a line to write in, selected). */
export function secretAt(v: string, s: number, e: number): TextEdit {
  const said = v.slice(s, e).trim() || 'Only the GM sees this'
  return blockAt(v, s, e, `:::secret\n${said}\n:::`, [10, 10 + said.length])
}

/** A callout box (foldable: closed until clicked) around the selected text, its title selected. */
export function calloutAt(v: string, s: number, e: number, foldable = false): TextEdit {
  const said = v.slice(s, e).trim()
  const title = foldable ? 'More' : 'Note'
  const head = `> [!note]${foldable ? '-' : ''} ${title}`
  const body = (said || 'Text').split('\n').map(l => `> ${l}`).join('\n')
  return blockAt(v, s, e, `${head}\n${body}`, [head.length - title.length, head.length])
}
