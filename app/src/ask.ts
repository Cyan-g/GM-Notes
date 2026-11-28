// The app's "are you sure" question, in its own dialog (AskDialog.vue, mounted once in App.vue) instead of the
// system's confirm() box: it wears the theme, names its buttons for what they do, and doesn't block the window.
//   if (!(await ask({ title: `Delete “${e.name}”?`, yes: 'Delete', danger: true }))) return
import { reactive } from 'vue'

export interface Question {
  /** The question itself, e.g. Delete “Brakka”? */
  title: string
  /** What happens, and what can be undone; a blank line starts a new paragraph. */
  text?: string
  /** The button that goes ahead, named for what it does ("Delete", "Heal anyway"). */
  yes: string
  /** The button that leaves things as they are ("Cancel" when not given); false: none (a message, tell()). */
  no?: string | false
  /** Going ahead loses something: its button is drawn in the danger colour and the other one has the focus. */
  danger?: boolean
}

/** The question shown now, if any (AskDialog.vue). */
export const asking = reactive<{ q: Question | null; n: number }>({ q: null, n: 0 })
let resolve: ((yes: boolean) => void) | null = null

/** Ask, and wait for the answer: true to go ahead. A new question answers one still open with "no". */
export function ask(q: Question): Promise<boolean> {
  resolve?.(false)
  asking.q = q
  asking.n++
  return new Promise(r => { resolve = r })
}

/** A message with one OK button (an error, a refusal), instead of the system's alert() box. */
export async function tell(title: string, text?: string) { await ask({ title, text, yes: 'OK', no: false }) }

/** The answer (AskDialog.vue): closes the question. */
export function answer(yes: boolean) {
  const r = resolve
  resolve = null
  asking.q = null
  r?.(yes)
}
