// What a writing box (LinkTextarea) does with Tab and its right-click menu: the edits come from text/textInsert.ts and
// are typed into the box as one edit (the browser's undo takes them back), so the box's own input/change listeners see
// them as typing. The menu: cut, copy and paste, then what to insert where the caret is (headings, a divider, a table,
// lists and checklists, boxes, a GM-only block), then what the box adds (`more`: a link, a picture).
import type { MenuNode } from '../../app/menu'
import { playerMode } from '../../data/store'
import { NEW_TABLE } from '../../text/textTables'
import { blockAt, calloutAt, headingAt, indentLines, listAt, secretAt, type TextEdit } from '../../text/textInsert'

export function applyEdit(el: HTMLTextAreaElement, ed: TextEdit | null) {
  if (!ed) return
  el.focus()
  el.setSelectionRange(ed.from, ed.to)
  const same = el.value.slice(ed.from, ed.to) === ed.text
  // execCommand keeps the undo history (and fires input); setRangeText where it isn't there
  if (!same && !document.execCommand('insertText', false, ed.text)) {
    el.setRangeText(ed.text, ed.from, ed.to, 'end')
    el.dispatchEvent(new Event('input', { bubbles: true }))
  }
  el.setSelectionRange(...ed.sel)
}

/** Tab / Shift+Tab: the caret's lines in or out. After Esc, Tab leaves the box as usual (for the keyboard alone). */
export function onTabKey(el: HTMLTextAreaElement, ev: KeyboardEvent, state: { leave: boolean }) {
  if (ev.key === 'Escape') { state.leave = true; return }
  if (ev.key !== 'Tab') { if (!['Shift', 'Control', 'Alt', 'Meta'].includes(ev.key)) state.leave = false; return }
  if (ev.defaultPrevented || ev.ctrlKey || ev.altKey || ev.metaKey || state.leave) return
  ev.preventDefault()
  applyEdit(el, indentLines(el.value, el.selectionStart, el.selectionEnd, ev.shiftKey))
}

async function paste(el: HTMLTextAreaElement) {
  el.focus()
  if (document.execCommand('paste')) return
  const text = await navigator.clipboard?.readText().catch(() => '')
  if (text) applyEdit(el, { from: el.selectionStart, to: el.selectionEnd, text, sel: [el.selectionStart + text.length, el.selectionStart + text.length] })
}

const SEP: MenuNode = { label: '', separator: true }

/** The right-click menu for this box. `tables`: the box edits tables as grids (a table can go in). */
export function writeMenu(el: HTMLTextAreaElement, opts: { tables?: boolean; more?: () => MenuNode[] } = {}): MenuNode[] {
  const s = () => el.selectionStart, e = () => el.selectionEnd, v = () => el.value
  const run = (make: () => TextEdit | null) => () => applyEdit(el, make())
  const picked = el.selectionEnd > el.selectionStart
  const more = opts.more?.() ?? []
  return [
    ...(picked ? [
      { label: 'Cut', hint: 'Ctrl+X', action: () => { el.focus(); document.execCommand('cut') } },
      { label: 'Copy', hint: 'Ctrl+C', action: () => { el.focus(); document.execCommand('copy') } },
    ] : []),
    { label: 'Paste', hint: 'Ctrl+V', action: () => void paste(el) },
    SEP,
    { label: 'Heading', children: () => [1, 2, 3].map(n => ({ label: `Heading ${n}`, hint: '#'.repeat(n), action: run(() => headingAt(v(), s(), n)) })) },
    { label: 'Divider', hint: '---', action: run(() => blockAt(v(), s(), e(), '---')) },
    ...(opts.tables ? [{ label: 'Table', action: run(() => blockAt(v(), s(), e(), NEW_TABLE)) }] : []),
    { label: 'List', hint: '-', note: 'The line, or every selected line, as a list', action: run(() => listAt(v(), s(), e())) },
    { label: 'Checklist', hint: '- [ ]', note: 'The line, or every selected line, as boxes to tick', action: run(() => listAt(v(), s(), e(), true)) },
    { label: 'Callout box', action: run(() => calloutAt(v(), s(), e())) },
    { label: 'Foldable box', note: 'Closed until clicked', action: run(() => calloutAt(v(), s(), e(), true)) },
    ...(playerMode.value ? [] : [{ label: 'GM-only block', uiIcon: 'padlock' as const, action: run(() => secretAt(v(), s(), e())) }]),
    ...(more.length ? [SEP, ...more] : []),
  ]
}
