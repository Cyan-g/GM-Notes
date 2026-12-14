<script setup lang="ts">
// "Which is this?": the open world has the same world ID as a world in another folder (a copy, or the same world
// moved). Both copies side by side (when each last changed, how many entries, players sending characters, the GM world
// it follows), the newer one marked, then the choice: keep using this one, open the other one instead, or make this a
// separate world (not for a player's world: their character would come back as a new one). A dialog on a computer, a
// page on a phone (#/copy; `page`). Until it's answered, syncing and sending to players wait (see App.vue's banner).
import { computed, onMounted, ref } from 'vue'
import ModalFrame from '../ui/ModalFrame.vue'
import { summarizeWorld, type WorldSummary } from '../../../shared/worldSummary'
import { state } from '../../data/store'
import { loadWorlds, settleCopy, switchWorld, worlds } from '../../data/worlds'
import { desktop } from '../../storage/desktop'
import { startHosting } from '../../sync/sync'
import { busy, isBusy } from '../../app/busy'
import { dayText, timeText } from '../../app/dates'
import { errorText } from '../../app/errors'
import { android } from '../../app/shell'
import { go } from '../../app/router'

const props = defineProps<{ page?: boolean }>()
const emit = defineEmits<{ close: [] }>()

const other = computed(() => state.copyOf)
const here = computed<WorldSummary | null>(() => (state.db ? summarizeWorld(state.db) : null))
const there = ref<WorldSummary | null>(null)
const error = ref('')
onMounted(async () => {
  if (!other.value) return
  void loadWorlds()
  try { there.value = await desktop!.worlds.summary(other.value.dir) } catch (e) { error.value = errorText(e) }
})

/** The copy changed last ('here', 'there'), or null when it can't be told. */
const newer = computed(() => {
  const a = here.value?.lastChange, b = there.value?.lastChange
  if (!a || !b || a === b) return null
  return a > b ? 'here' : 'there'
})
/** This copy's folder (a computer shows both). */
const hereDir = computed(() => worlds.list.find(x => x.current)?.dir ?? '')
/** Both hold the same: either one can be kept. */
const same = computed(() => !!here.value && !!there.value && here.value.entries === there.value.entries && here.value.lastChange === there.value.lastChange)
/** A player's world: no "separate" (their character would go out again as a new one). */
const player = computed(() => !!state.db?.follow)

const when = (iso: string | null) => (iso ? `${dayText(iso)}, ${timeText(iso)}` : 'nothing yet')
const rows = (s: WorldSummary) => [
  ['Last change', when(s.lastChange)],
  ['Entries', String(s.entries)],
  ...(s.follows ? [['Follows', s.follows]] : []),
  ...(s.players ? [['Players', `${s.players} ${s.players === 1 ? 'sends' : 'send'} characters`]] : []),
]

const done = () => { if (props.page) go('#/'); else emit('close') }
const working = computed(() => isBusy('which-copy'))
async function keep() {
  if (await busy('which-copy', 'Keeping this copy', async () => { await settleCopy(false); await startHosting(); return true })) done()
}
async function separate() {
  if (await busy('which-copy', 'Giving the world its own ID', async () => { await settleCopy(true); await startHosting(); return true })) done()
}
async function openOther() {
  const dir = other.value?.dir
  if (!dir) return
  await busy('which-copy', 'Opening the other copy', async () => {
    await loadWorlds()
    const w = worlds.list.find(x => x.dir === dir)
    if (!w) throw new Error('The other copy isn\'t in your worlds any more.')
    await switchWorld(w)
  })
}
</script>

<template>
  <ModalFrame :inline="page" title="Which is this?" class="which-copy" aria-label="Which copy is this?" @close="emit('close')">
    <div class="wc" :class="{ 'wc-page': page }">
      <h1 v-if="page" class="wc-title">Which is this?</h1>
      <p v-if="!other" class="muted">This world isn't a copy of another one any more.</p>
      <template v-else>
        <p>Two folders hold this world, with the same world ID. Only one can sync with your devices and send to players.</p>
        <div class="wc-cols">
          <section class="card wc-col" :class="{ newer: newer === 'here' }">
            <h3>This one <span v-if="newer === 'here'" class="wc-newer">newer</span></h3>
            <p v-if="!android && hereDir" class="small muted wc-dir">{{ hereDir }}</p>
            <dl v-if="here"><template v-for="[k, v] in rows(here)" :key="k"><dt>{{ k }}</dt><dd>{{ v }}</dd></template></dl>
          </section>
          <section class="card wc-col" :class="{ newer: newer === 'there' }">
            <h3>“{{ other.title }}” <span v-if="newer === 'there'" class="wc-newer">newer</span></h3>
            <p v-if="!android" class="small muted wc-dir">{{ other.dir }}</p>
            <dl v-if="there"><template v-for="[k, v] in rows(there)" :key="k"><dt>{{ k }}</dt><dd>{{ v }}</dd></template></dl>
            <p v-else-if="error" class="small error">{{ error }}</p>
            <p v-else class="small muted" role="status"><span class="spinner" aria-hidden="true" />Reading it…</p>
          </section>
        </div>
        <p v-if="same" class="small muted">Both hold the same entries and changes: keeping either one loses nothing.</p>
        <div class="wc-choices">
          <button type="button" :class="{ primary: newer !== 'there', 'is-busy': working }" :disabled="working" @click="keep">
            <b>Keep using this one</b>
            <span class="small">{{ android ? 'The other stays in your worlds as an older copy, not synced, until you delete it.' : 'The other folder leaves the list of worlds; its files stay where they are.' }}</span>
          </button>
          <button type="button" :class="{ primary: newer === 'there' }" :disabled="working || !there" @click="openOther">
            <b>Open the other one instead</b>
            <span class="small">This one stays as it is; you choose again there.</span>
          </button>
          <button v-if="!player" type="button" :disabled="working" @click="separate">
            <b>Make this a separate world</b>
            <span class="small">It gets its own ID. Players, paired devices and player copies stay with the other one.</span>
          </button>
        </div>
      </template>
    </div>
  </ModalFrame>
</template>
