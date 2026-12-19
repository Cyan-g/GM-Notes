// How every list of chips with a box to type in behaves (ListInput, TokenField, ProfChips): Enter or a comma adds what's
// typed as a chip, Backspace in an empty box removes the last chip, and leaving the box adds what was typed. A
// suggestion picked from the box's list (SuggestInput) adds it too.
import { ref } from 'vue'

export interface ChipTyping {
  /** Add the typed text; false keeps it in the box (it matched nothing that can be added). */
  add: (text: string) => boolean | void
  /** Remove the last chip (Backspace in the empty box). */
  removeLast: () => void
}

export function useChipTyping(o: ChipTyping) {
  const typed = ref('')
  function commit() {
    const v = typed.value.trim().replace(/,+$/, '').trim()
    if (!v) { typed.value = ''; return }
    if (o.add(v) !== false) typed.value = ''
  }
  function onKeydown(ev: KeyboardEvent) {
    if (ev.key === 'Enter' || ev.key === ',') { ev.preventDefault(); commit() }
    else if (ev.key === 'Backspace' && !typed.value) o.removeLast()
  }
  /** SuggestInput sends its own change event when a suggestion is picked; the browser's own on leaving is `blur`'s job. */
  function onChange(ev: Event) { if (!ev.isTrusted) commit() }
  /** The handlers for the box: `<SuggestInput v-model="typed" v-bind="box" />`. */
  const box = { onKeydown, onChange, onBlur: commit }
  return { typed, commit, box }
}
