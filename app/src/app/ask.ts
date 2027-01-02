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
  /** Asks for a number too, 1 to `max`; `fits`: how many there's room for, offered on a button of its own. */
  amount?: { max: number; fits?: number }
}

/** The question shown now, if any (AskDialog.vue). */
export const asking = reactive<{ q: Question | null; n: number }>({ q: null, n: 0 })
/** What was answered: yes or no, a number (`amount`), or null when it was closed without an answer. */
type Answer = boolean | number | null
let resolve: ((a: Answer) => void) | null = null

/** Show a question; what's answered. One still open is closed without an answer. */
function show(q: Question): Promise<Answer> {
  resolve?.(null)
  asking.q = q
  asking.n++
  return new Promise(r => { resolve = r })
}

/** Ask, and wait for the answer: true to go ahead. A new question answers one still open with "no". */
export async function ask(q: Question): Promise<boolean> { return (await askOrNot(q).answer) === true }

/** Ask, where it matters whether the user answered at all: null when the question was closed without an answer (another
 * question took its place, or `close()`, e.g. when what it asked about went away). */
export function askOrNot(q: Question): { answer: Promise<boolean | null>; close: () => void } {
  const given = show(q), n = asking.n
  const answer = given.then(a => (a === null ? null : a !== false))
  return { answer, close: () => { if (asking.n === n && asking.q) { const r = resolve; resolve = null; asking.q = null; r?.(null) } } }
}

/** Ask how many, 1 to `max`; undefined when it was cancelled. */
export async function askAmount(q: Question & { amount: { max: number; fits?: number } }): Promise<number | undefined> {
  const a = await show(q)
  return typeof a === 'number' ? Math.max(1, Math.min(q.amount.max, Math.floor(a))) : undefined
}

/** A message with one OK button (an error, a refusal), instead of the system's alert() box. */
export async function tell(title: string, text?: string) { await ask({ title, text, yes: 'OK', no: false }) }

/** The answer (AskDialog.vue): closes the question. */
export function answer(a: boolean | number) {
  const r = resolve
  resolve = null
  asking.q = null
  r?.(a)
}
