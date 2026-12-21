// The stops of a campaign journal, as a book (JournalBook) or plain (JournalPlain): the cover, one per session in the
// order they were played, and the blank page for the next one. Which one is open (the session the address names, else
// the one last open in this campaign this visit, else the latest), where that is in words, the address following it
// without a step in the history for each, and the keys that move: ← → (Page Up, Page Down), Home the cover, End the
// blank page. How the journal gets from one stop to another (a page turning over, or none) is `go`'s.
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { Entry, Id } from '../../model/types'
import { sessionsOf } from '../../world/sessions'
import { hrefEntry, replaceTo } from '../../app/router'
import { writeOnOpen } from '../../world/journal'
import type { Leaf } from './JournalPage.vue'

/** Whether a key or a press goes to something being typed in (a page's text, a field): not the journal's. */
export const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))
/** The stop last open in each campaign this visit: a session's id, 'cover' or 'next'. */
const lastOpen = new Map<string, string>()

export function useJournalStops(props: { campaign: Entry; at?: Id }, go: (i: number) => void) {
  const sessions = computed(() => sessionsOf(props.campaign.id))
  const leaves = computed<Leaf[]>(() => [{ kind: 'cover' }, ...sessions.value.map(s => ({ kind: 'session' as const, s })), { kind: 'next' }])
  function indexFor(at: Id | undefined): number {
    const l = leaves.value
    const key = at ?? lastOpen.get(props.campaign.id)
    if (key === 'cover') return 0
    if (key === 'next') return l.length - 1
    const i = key ? l.findIndex(x => x.kind === 'session' && x.s.id === key) : -1
    // a campaign opened afresh: its latest session (the cover while it has none)
    return i >= 0 ? i : Math.max(0, l.length - 2)
  }
  const page = ref(indexFor(props.at))
  watch(() => [props.at, props.campaign.id, leaves.value.length] as const, () => { const i = indexFor(props.at); if (i !== page.value) page.value = i })
  const leaf = computed(() => leaves.value[Math.min(page.value, leaves.value.length - 1)])

  /** The journal is open at stop `i` now: the address follows it (a session made here stops being the one to write). */
  function arrive(i: number) {
    writeOnOpen.value = null
    const x = leaves.value[i]
    lastOpen.set(props.campaign.id, x.kind === 'session' ? x.s.id : x.kind)
    replaceTo(hrefEntry(x.kind === 'session' ? x.s.id : props.campaign.id))
  }

  /** Where the journal is open, in words for its bar. */
  const where = computed(() => (leaf.value.kind === 'cover' ? 'The party' : leaf.value.kind === 'next' ? 'The next session'
    : `Session ${leaf.value.s.fields.number ?? page.value} of ${sessions.value.length}`))
  /** The same, short enough for the phone's button column ("66/68"). */
  const whereShort = computed(() => (leaf.value.kind === 'cover' ? 'Party' : leaf.value.kind === 'next' ? 'Next'
    : `${leaf.value.s.fields.number ?? page.value}/${sessions.value.length}`))

  function onKey(ev: KeyboardEvent) {
    if (ev.altKey || ev.ctrlKey || ev.metaKey || typing(ev.target) || document.querySelector('.modal-back')) return
    if (ev.key === 'ArrowRight' || ev.key === 'PageDown') { ev.preventDefault(); go(page.value + 1) }
    else if (ev.key === 'ArrowLeft' || ev.key === 'PageUp') { ev.preventDefault(); go(page.value - 1) }
    else if (ev.key === 'Home') { ev.preventDefault(); go(0) }
    else if (ev.key === 'End') { ev.preventDefault(); go(leaves.value.length - 1) }
  }
  onMounted(() => window.addEventListener('keydown', onKey))
  onBeforeUnmount(() => window.removeEventListener('keydown', onKey))

  return { sessions, leaves, page, leaf, arrive, where, whereShort }
}
