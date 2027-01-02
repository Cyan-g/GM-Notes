// A box text is written in, as the writing menu, Tab and the saving of [[Name]] links see it: a plain text area
// (LinkTextarea) or the editor that shows headings and links as they'll read (live/LiveEditor.vue).
import type { TextEdit } from '../../text/textInsert'

export interface WriteBox {
  readonly value: string
  readonly selectionStart: number
  readonly selectionEnd: number
  /** The browser checks its spelling (corrections in the menu). */
  readonly spellcheck: boolean
  focus(): void
  /** One typed edit (undo takes it back), the selection put where it says. */
  apply(ed: TextEdit): void
}

export const textareaBox = (el: HTMLTextAreaElement): WriteBox => ({
  get value() { return el.value },
  get selectionStart() { return el.selectionStart },
  get selectionEnd() { return el.selectionEnd },
  get spellcheck() { return el.spellcheck },
  focus: () => el.focus(),
  apply(ed) {
    el.focus()
    el.setSelectionRange(ed.from, ed.to)
    const same = el.value.slice(ed.from, ed.to) === ed.text
    // execCommand keeps the undo history (and fires input); setRangeText where it isn't there
    if (!same && !document.execCommand('insertText', false, ed.text)) {
      el.setRangeText(ed.text, ed.from, ed.to, 'end')
      el.dispatchEvent(new Event('input', { bubbles: true }))
    }
    el.setSelectionRange(...ed.sel)
  },
})
