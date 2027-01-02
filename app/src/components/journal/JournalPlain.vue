<script setup lang="ts">
// A campaign's journal without the book (Theme → Campaign journal: Plain): the same stops as the book (journalStops.ts:
// the cover with the party and the campaign's overview, each session, the blank page for the next one) with the same
// bar, keys and arrows at the sides, but no paper, frame, page turn or numbers: one stop at a time, its text read
// with checklists to tick, written after Write as in the book (JournalPage plain). A session's facts and log are left of
// its text while it's read (journal.css), else above it.
import { nextTick, ref, watch } from 'vue'
import type { Entry, Id } from '../../model/types'
import JournalPage from './JournalPage.vue'
import JournalBar from './JournalBar.vue'
import { useJournalStops } from './journalStops'
import { writeOnOpen, writingOn } from '../../world/journal'

/** `at`: the session the journal is opened at (else the stop last open in this campaign, else its latest session). */
const props = defineProps<{ campaign: Entry; at?: Id }>()
const pageEl = ref<HTMLElement | null>(null)
const { leaves, page, leaf, arrive, where, whereShort } = useJournalStops(props, go)
function go(i: number) {
  if (i < 0 || i >= leaves.value.length || i === page.value) return
  page.value = i
  arrive(i)
  pageEl.value?.scrollTo({ top: 0 })
}
// writing starts: the two columns read side by side go one under the other, so the writing box is brought to the top
watch(writingOn, on => { if (on) void nextTick(() => pageEl.value?.querySelector('.jright.writing')?.scrollIntoView({ block: 'start' })) }, { flush: 'post' })
</script>

<template>
  <div class="journal journal-plain">
    <JournalBar :campaign="campaign" :page="page" :last="leaves.length - 1" :where="where" :where-short="whereShort" @go="go" />
    <div class="jplain">
      <button type="button" class="book-edge prev" title="The page before (←)" aria-label="The page before" :disabled="page <= 0" @click="go(page - 1)">‹</button>
      <div ref="pageEl" class="jplain-page card">
        <JournalPage :key="leaf.kind === 'session' ? leaf.s.id : leaf.kind" :campaign="campaign" :leaf="leaf" side="both" :num="page * 2 + 1" plain
                     :write-now="leaf.kind === 'session' && leaf.s.id === writeOnOpen" />
      </div>
      <button type="button" class="book-edge next" title="The page after (→)" aria-label="The page after" :disabled="page >= leaves.length - 1" @click="go(page + 1)">›</button>
    </div>
  </div>
</template>
