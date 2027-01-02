// What the editor knows of its text besides the letters: its headings (text/liveSpans.ts), which of them are folded and
// where its tables are, kept right as it changes; and the edits that would break what isn't seen (a folded section, a
// table drawn as a grid).
import { Annotation, EditorState, StateEffect, StateField, type Transaction, type TransactionSpec } from '@codemirror/state'
import { outlineOf, type Heading, type Outline } from '../../../text/liveSpans'
import { tableRanges, type TableRange } from '../../../text/textTables'

/** An edit that isn't typing: the text changed from outside, or a table's grid writing itself back. */
export const ownEdit = Annotation.define<boolean>()
export const outline = StateField.define<Outline>({ create: s => outlineOf(s.doc.toString()), update: (v, tr) => (tr.docChanged ? outlineOf(tr.newDoc.toString()) : v) })
export const tables = StateField.define<TableRange[]>({ create: s => tableRanges(s.doc.toString()), update: (v, tr) => (tr.docChanged ? tableRanges(tr.newDoc.toString()) : v) })

/** Fold or unfold the heading whose line starts here. */
export const toggleFold = StateEffect.define<number>({ map: (v, c) => c.mapPos(v, 1) })
/** The folded headings (where their lines start). The caret going into one opens it. */
export const folds = StateField.define<number[]>({
  create: () => [],
  update(v, tr) {
    if (!tr.docChanged && !tr.selection && !tr.effects.some(e => e.is(toggleFold))) return v
    let next = tr.docChanged ? v.map(p => tr.changes.mapPos(p, 1)) : v
    for (const e of tr.effects) if (e.is(toggleFold)) next = next.includes(e.value) ? next.filter(p => p !== e.value) : [...next, e.value]
    if (!next.length) return v.length ? [] : v
    const { headings } = tr.state.field(outline), { head, empty } = tr.newSelection.main
    return next.filter(p => headings.some(h => h.from === p && h.folds && !(head > h.end && (head < h.to || (empty && head === h.to)))))
  },
})
/** The folded headings' sections, the ones inside another folded one left out. */
export function foldedOf(state: EditorState): Heading[] {
  const f = state.field(folds)
  if (!f.length) return []
  const out: Heading[] = []
  for (const h of state.field(outline).headings) if (f.includes(h.from) && !(out.length && h.from < out[out.length - 1].to)) out.push(h)
  return out
}

/** Keep typing and deleting from reaching what isn't shown as text. */
const guard = EditorState.transactionFilter.of((tr: Transaction): TransactionSpec | readonly TransactionSpec[] => {
  if (tr.annotation(ownEdit) || tr.isUserEvent('undo') || tr.isUserEvent('redo')) return tr
  const s = tr.startState, folded = foldedOf(s)
  if (!tr.docChanged) {
    // a click right of a folded heading lands after what it hides: it means the heading's end
    const sel = tr.selection?.main, h = sel?.empty ? folded.find(x => x.to === sel.head) : undefined
    return h ? [tr, { selection: { anchor: h.end } }] : tr
  }
  let result: TransactionSpec | readonly TransactionSpec[] = tr
  tr.changes.iterChanges((a, b, _c, _d, ins) => {
    if (result !== tr) return
    for (const h of folded) {
      const open = { effects: toggleFold.of(h.from) }
      const part = (a < h.to && b > h.end) || (a === h.to && b > a)
      if (part && !(a <= h.from && b >= h.to)) { result = ins.length ? [tr, open] : open; return } // (deleting into it only opens it)
      if (a === h.end && b === a && ins.lines > 1) { result = [tr, open]; return }
    }
    for (const t of s.field(tables)) {
      if (a <= t.from && b >= t.to && b > a) continue // the whole table with it
      if (a < t.to && b > t.from) { result = []; return }
      const typed = a === b && ins.length > 0, words = ins.toString()
      if (typed && a === t.from) { result = { changes: { from: a, insert: `${words}\n\n` }, selection: { anchor: a + words.length }, userEvent: 'input' }; return }
      if (typed && a === t.to) { result = { changes: { from: a, insert: `\n\n${words}` }, selection: { anchor: a + 2 + words.length }, userEvent: 'input' }; return }
      // a line right under a table would read as its next row
      if (typed && a === t.to + 1 && words.trim() && !s.doc.lineAt(a).length) { result = { changes: { from: a, insert: `\n${words}` }, selection: { anchor: a + 1 + words.length }, userEvent: 'input' }; return }
      if (b > a && b === t.from && s.doc.lineAt(a).from !== a) { result = []; return }
      if (b > a && !ins.length && (a === t.to || a === t.to + 1) && !/^(\n?$|\n\n)/.test(s.sliceDoc(t.to, a) + s.sliceDoc(b, b + 2))) { result = []; return }
    }
  })
  return result
})

/** All of it; `folded`: whether a heading starts folded. */
export const liveState = (folded: (h: Heading) => boolean) => [
  outline, tables, folds.init(s => outlineOf(s.doc.toString()).headings.filter(h => h.folds && folded(h)).map(h => h.from)), guard,
]
