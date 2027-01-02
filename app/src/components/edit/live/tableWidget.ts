// A table in the editor's text, drawn as the grid it's edited in (TableGrid). Each change writes the table's text back
// where it stands; the grid stays the same one on the page meanwhile, so the cell being typed in keeps the focus.
import { h, render, shallowReactive, type AppContext } from 'vue'
import { EditorView, WidgetType } from '@codemirror/view'
import { tableText, type Table, type TableRange } from '../../../text/textTables'
import TableGrid from '../TableGrid.vue'
import { ownEdit, tables } from './liveState'

interface Held extends HTMLElement { shown?: { table: Table; above: boolean; below: boolean } }

export class TableWidget extends WidgetType {
  /** `above`, `below`: nothing can be clicked there to write in (the text starts or ends with it). */
  constructor(readonly t: TableRange, readonly above: boolean, readonly below: boolean, readonly app: AppContext) { super() }
  eq(o: TableWidget) { return o.t.raw === this.t.raw && o.above === this.above && o.below === this.below }
  toDOM(view: EditorView) {
    const dom: Held = document.createElement('div')
    dom.className = 'lv-table'
    const shown = dom.shown = shallowReactive({ table: this.t.table, above: this.above, below: this.below })
    const range = () => { const at = view.posAtDOM(dom); return view.state.field(tables).find(t => t.from <= at && at <= t.to) }
    const put = (insert: string) => { const r = range(); if (r) view.dispatch({ changes: { from: r.from, to: r.to, insert }, annotations: ownEdit.of(true), userEvent: 'input' }) }
    const text = (where: 'above' | 'below') => {
      const r = range()
      if (!r) return
      const at = where === 'above' ? r.from : r.to
      view.dispatch({ changes: { from: at, insert: '\n\n' }, selection: { anchor: where === 'above' ? at : at + 2 }, annotations: ownEdit.of(true), userEvent: 'input' })
      view.focus()
    }
    const add = (where: 'above' | 'below') => h('button', { type: 'button', class: 'link-btn small', onClick: () => text(where) }, `+ Text ${where}`)
    const Root = () => [shown.above ? add('above') : null, h(TableGrid, { table: shown.table, onUpdate: (t: Table) => put(tableText(t)), onRemove: () => put('') }), shown.below ? add('below') : null]
    const node = h(Root)
    node.appContext = this.app
    render(node, dom)
    return dom
  }
  updateDOM(dom: Held) {
    if (!dom.shown) return false
    Object.assign(dom.shown, { table: this.t.table, above: this.above, below: this.below })
    return true
  }
  destroy(dom: HTMLElement) { render(null, dom) }
  get estimatedHeight() { return 90 + this.t.table.rows.length * 34 }
  ignoreEvent() { return true }
}
