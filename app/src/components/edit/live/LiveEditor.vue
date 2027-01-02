<script setup lang="ts">
// The box a page's text is written in: markdown, drawn as it'll read wherever the caret isn't (liveMarks.ts), its
// sections folding at their headings as in reading (liveState.ts; the same folds, kept under `foldKey`), its tables
// grids. CodeMirror does the typing, undo and selection; the text itself stays plain markdown.
// Tab, the right-click menu and the hint on where a link goes work as in the short text boxes (LinkTextarea).
import { EditorSelection, EditorState } from '@codemirror/state'
import { EditorView, keymap, placeholder as placeholderText } from '@codemirror/view'
import { history, historyKeymap, insertNewline, standardKeymap } from '@codemirror/commands'
import { getCurrentInstance, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { linkHold, writeBoxes } from '../../../data/edit'
import { android } from '../../../app/shell'
import type { MenuNode } from '../../../app/menu'
import { linkHint, type LinkHint } from '../../../text/textHighlight'
import type { Heading } from '../../../text/liveSpans'
import { foldName, foldsOf, keepFolds } from '../../entry/headingFold'
import type { WriteBox } from '../writeBox'
import { onTabKey, openWriteMenu } from '../writeMenu'
import { folds, liveState, outline, ownEdit } from './liveState'
import { liveMarks } from './liveMarks'

/** `links`: a click on a link opens it, as when reading (else it puts the caret there). */
const props = defineProps<{ value: string; placeholder?: string; foldKey?: string; more?: () => MenuNode[]; links?: boolean }>()
/** `typed`: something was typed (the suggestions after [[ and ++). `keydown`, `paste` and `drop` come before the editor
 *  handles them; one that's prevented is left alone. */
const emit = defineEmits<{ update: [string]; typed: []; blur: []; keydown: [KeyboardEvent]; paste: [ClipboardEvent]; drop: [DragEvent] }>()
const host = ref<HTMLDivElement>()
const hint = ref<LinkHint>()
let view: EditorView | undefined
const clean = (v: string | undefined) => (v ?? '').replace(/\r\n?/g, '\n')
const app = getCurrentInstance()!.appContext

const box: WriteBox = {
  get value() { return view?.state.doc.toString() ?? '' },
  get selectionStart() { return view?.state.selection.main.from ?? 0 },
  get selectionEnd() { return view?.state.selection.main.to ?? 0 },
  spellcheck: true,
  focus: () => view?.focus(),
  apply(ed) {
    if (!view) return
    view.focus()
    const same = view.state.sliceDoc(ed.from, ed.to) === ed.text
    view.dispatch({ ...(same ? {} : { changes: { from: ed.from, to: ed.to, insert: ed.text } }), selection: EditorSelection.single(...ed.sel), userEvent: 'input', scrollIntoView: true })
  },
}
/** Where the caret is on the screen (the suggestions open under it). */
const caret = () => view?.coordsAtPos(view.state.selection.main.head) ?? null
defineExpose({ box, caret })

// ---- the folds, shared with the text as read ----
const nameOf = (h: Heading) => foldName(h.text, h.n)
function saveFolds(state: EditorState) {
  if (!props.foldKey) return
  const all = state.field(outline).headings.filter(h => h.folds), shut = state.field(folds)
  const keep = new Set(foldsOf(props.foldKey))
  for (const h of all) if (shut.includes(h.from)) keep.add(nameOf(h)); else keep.delete(nameOf(h))
  keepFolds(props.foldKey, keep)
}

const tabState = { leave: false }
function onMenu(ev: MouseEvent, v: EditorView) {
  if (android) return false
  // the caret goes where the click was, unless that's in what's selected
  const at = v.posAtCoords({ x: ev.clientX, y: ev.clientY }), { from, to } = v.state.selection.main
  if (at != null && (at < from || at > to)) v.dispatch({ selection: { anchor: at } })
  openWriteMenu(ev, box, { tables: true, more: props.more })
  return ev.defaultPrevented // (let through for the spell checker, which says what's under the mouse)
}
onMounted(() => {
  const start = foldsOf(props.foldKey ?? '')
  view = new EditorView({
    parent: host.value,
    state: EditorState.create({
      doc: clean(props.value),
      extensions: [
        EditorView.domEventHandlers({
          keydown(ev) { emit('keydown', ev); if (!ev.defaultPrevented) onTabKey(box, ev, tabState); return ev.defaultPrevented },
          paste(ev) { emit('paste', ev); return ev.defaultPrevented },
          drop(ev) { emit('drop', ev); return ev.defaultPrevented },
          contextmenu: onMenu,
          blur() {
            hint.value = undefined
            emit('blur')
            // a [[Name]] left as typed while the caret was in it: saved once more, now that it's finished
            if (linkHold.box === box) { linkHold.box = null; emit('update', box.value) }
          },
        }),
        history(), keymap.of([{ key: 'Enter', run: insertNewline, shift: insertNewline }, ...historyKeymap, ...standardKeymap]),
        EditorState.tabSize.of(4), EditorView.lineWrapping, placeholderText(props.placeholder ?? ''),
        EditorView.contentAttributes.of({ spellcheck: 'true', autocapitalize: 'sentences', 'aria-label': 'Text' }),
        liveState(h => start.has(nameOf(h))), liveMarks(app, props.links),
        EditorView.updateListener.of(u => {
          const own = u.transactions.some(t => t.docChanged && t.annotation(ownEdit) && !t.isUserEvent('input'))
          if (u.docChanged && !own) emit('update', u.state.doc.toString())
          if (u.transactions.some(t => t.docChanged && (t.isUserEvent('input') || t.isUserEvent('delete')) && !t.annotation(ownEdit))) emit('typed')
          if (u.startState.field(folds) !== u.state.field(folds)) saveFolds(u.state)
          if (u.docChanged || u.selectionSet || u.focusChanged) {
            const l = u.state.doc.lineAt(u.state.selection.main.head)
            hint.value = u.view.hasFocus ? linkHint(l.text, u.state.selection.main.head - l.from) : undefined
          }
        }),
      ],
    }),
  })
  writeBoxes.set(view.contentDOM, box)
})
onBeforeUnmount(() => view?.destroy())

// the text changed from outside (saving turns [[Name]] into its id): only the letters that differ, so the caret stays
watch(() => props.value, v => {
  const next = clean(v), was = box.value
  if (!view || next === was) return
  let a = 0, z = 0
  while (a < was.length && a < next.length && was[a] === next[a]) a++
  while (z < was.length - a && z < next.length - a && was[was.length - 1 - z] === next[next.length - 1 - z]) z++
  view.dispatch({ changes: { from: a, to: was.length - z, insert: next.slice(a, next.length - z) }, annotations: ownEdit.of(true) })
})
</script>

<template>
  <div class="lt-wrap">
    <div ref="host" class="lv-host" />
    <span v-if="hint" class="lt-hint" :class="{ missing: hint.missing }">{{ hint.text }}</span>
  </div>
</template>
