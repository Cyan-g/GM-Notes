// How the editor draws its text: headings at their size, bold, italic and links as they'll read, with the marks they're
// written with (#, **, [[ ]], ++ ++) left out until the caret is on them; GM-only lines tinted; an arrow by each
// heading that folds what's under it, and tables as grids (tableWidget.ts). Only what's drawn changes, never the text.
import type { AppContext } from 'vue'
import type { EditorState, Range } from '@codemirror/state'
import { Decoration, EditorView, ViewPlugin, WidgetType, type DecorationSet, type ViewUpdate } from '@codemirror/view'
import { lineSpans } from '../../../text/liveSpans'
import { musicAt } from '../../../world/musicLinks'
import { hrefEntry } from '../../../app/router'
import { linkTarget } from '../../../text/textHighlight'
import { foldedOf, folds, outline, tables, toggleFold } from './liveState'
import { TableWidget } from './tableWidget'

/** A link shown by its name; a click puts the caret in it, which shows it as written. With `href` (a session's log) it's
 * a real link, opened, previewed and played as in a text that's read: the caret gets to it from beside it. */
class LinkWidget extends WidgetType {
  constructor(readonly text: string, readonly cls: string, readonly href?: string) { super() }
  eq(o: LinkWidget) { return o.text === this.text && o.cls === this.cls && o.href === this.href }
  toDOM() {
    const s = document.createElement(this.href ? 'a' : 'span')
    s.className = this.cls; s.textContent = this.text
    if (this.href) {
      const a = s as HTMLAnchorElement
      a.href = this.href
      if (!this.href.startsWith('#')) { s.textContent = this.text.replace(/^♪ /, ''); a.classList.add('ml'); a.target = '_blank'; a.rel = 'noopener' } // (app/musicClicks.ts)
      a.addEventListener('mousedown', ev => { if (ev.button === 0) ev.preventDefault() }) // the caret stays where it is
    }
    return s
  }
  // a right click on an entry's link opens the writing menu, as elsewhere in the text
  ignoreEvent(ev: Event) { return !!this.href && !(ev.type === 'contextmenu' && this.href.startsWith('#')) }
}
/** A heading's arrow, or the "…" after a folded one: both fold and unfold it. */
class FoldWidget extends WidgetType {
  constructor(readonly at: number, readonly shut: boolean, readonly more = false) { super() }
  eq(o: FoldWidget) { return o.at === this.at && o.shut === this.shut && o.more === this.more }
  toDOM(view: EditorView) {
    const b = document.createElement(this.more ? 'span' : 'button')
    b.className = this.more ? 'lv-more' : 'md-fold'
    b.title = this.shut ? 'Unfold this section' : 'Fold this section'
    if (this.more) b.textContent = ' …'
    else { (b as HTMLButtonElement).type = 'button'; b.tabIndex = -1; b.setAttribute('aria-expanded', String(!this.shut)) }
    b.addEventListener('mousedown', ev => ev.preventDefault()) // the caret stays where it is
    b.addEventListener('click', () => {
      const h = view.state.field(outline).headings.find(x => x.from === this.at)
      if (!h) return
      // a caret in what folds away goes to the heading's end
      const { from, to } = view.state.selection.main, inside = !this.shut && to > h.end && from <= h.to
      view.dispatch({ effects: toggleFold.of(this.at), ...(inside ? { selection: { anchor: h.end } } : {}) })
    })
    return b
  }
  ignoreEvent() { return true }
}
const HIDE = Decoration.replace({})
const mark = (cls: string) => Decoration.mark({ class: cls })
const SPAN = { bold: mark('lv-bold'), italic: mark('lv-italic'), both: mark('lv-bold lv-italic'), strike: mark('lv-strike'), code: mark('lv-code'), web: mark('lv-web'), entry: mark('lv-link'), music: mark('lv-link') }
const MISSING = mark('lv-link missing')
const MARKS = mark('lv-marks')

function draw(view: EditorView, links: boolean): DecorationSet {
  const { state } = view, { doc } = state, out: Range<Decoration>[] = []
  const { headings, secret, code } = state.field(outline), shut = state.field(folds)
  const byLine = new Map(headings.map(h => [h.from, h]))
  /** The caret or selection touches this piece: it's shown as written. */
  const on = (from: number, to: number) => view.hasFocus && state.selection.ranges.some(r => r.from <= to && r.to >= from)
  const done = new Set<number>()
  for (const vis of view.visibleRanges) for (let at = vis.from; at <= vis.to;) {
    const line = doc.lineAt(at)
    at = line.to + 1
    if (done.has(line.number)) continue
    done.add(line.number)
    if (secret.has(line.number - 1)) out.push(Decoration.line({ class: 'lv-secret' }).range(line.from))
    if (code.has(line.number - 1)) { out.push(Decoration.line({ class: 'lv-codeline' }).range(line.from)); continue }
    const h = byLine.get(line.from)
    if (h) {
      const folded = h.folds && shut.includes(h.from)
      out.push(Decoration.line({ class: `lv-h lv-h${h.level}${folded ? ' md-folded' : ''}` }).range(line.from))
      if (h.folds) out.push(Decoration.widget({ widget: new FoldWidget(h.from, folded), side: -1 }).range(line.from))
      out.push((on(line.from, line.to) ? MARKS : HIDE).range(line.from, h.words))
    }
    for (const s of lineSpans(line.text, line.from)) {
      const open = on(s.from, s.to)
      const e = s.kind === 'entry' ? linkTarget(s.inner!) : undefined, missing = s.kind === 'entry' && !e
      if (s.inner != null && !open) {
        const label = s.kind === 'music' ? `♪ ${s.inner}` : /\|(.+)$/.exec(s.inner)?.[1].trim() || e?.name || s.inner
        const href = !links ? undefined : e ? hrefEntry(e.id) : s.kind === 'music' ? musicAt(line.text, s.from - line.from)?.link.url : undefined
        out.push(Decoration.replace({ widget: new LinkWidget(label, missing ? 'lv-link missing' : 'lv-link', href) }).range(s.from, s.to))
      } else {
        out.push((missing ? MISSING : SPAN[s.kind]).range(s.from, s.to))
        for (const [a, b] of s.hide) out.push((open ? MARKS : HIDE).range(a, b))
      }
    }
  }
  return Decoration.set(out, true)
}
const marks = (links: boolean) => ViewPlugin.fromClass(class {
  drawn: DecorationSet
  constructor(view: EditorView) { this.drawn = draw(view, links) }
  update(u: ViewUpdate) {
    if (u.docChanged || u.viewportChanged || u.selectionSet || u.focusChanged || u.startState.field(folds) !== u.state.field(folds)) this.drawn = draw(u.view, links)
  }
}, { decorations: p => p.drawn })

/** What takes more than a line: folded sections and tables. */
function blocks(state: EditorState, app: AppContext): DecorationSet {
  const shut = foldedOf(state), all = state.field(tables), out: Range<Decoration>[] = []
  for (const h of shut) out.push(Decoration.replace({ widget: new FoldWidget(h.from, true, true) }).range(h.end, h.to))
  for (const t of all) {
    if (shut.some(h => t.from >= h.end && t.to <= h.to)) continue
    const widget = new TableWidget(t, !state.sliceDoc(0, t.from).trim(), !state.sliceDoc(t.to).trim(), app)
    out.push(Decoration.replace({ widget, block: true }).range(t.from, t.to))
  }
  return Decoration.set(out, true)
}
/** `links`: a click on a link opens it, as when reading. */
export const liveMarks = (app: AppContext, links = false) => [
  marks(links), EditorView.decorations.compute([outline, folds, tables], s => blocks(s, app)),
  // the caret steps over a table, not into its text
  EditorView.atomicRanges.of(view => Decoration.set(view.state.field(tables).map(t => HIDE.range(t.from, t.to)))),
]
