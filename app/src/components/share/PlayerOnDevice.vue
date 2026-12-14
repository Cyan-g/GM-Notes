<script setup lang="ts">
// Share with players → A player on this computer: a player copy of this world for someone who plays on this computer
// too (sync/playerCopy.ts), and the optional lock on GM worlds here (DeviceLock.vue). Laid out as the live session's box.
import { onMounted, ref, watch } from 'vue'
import { ask } from '../../app/ask'
import { busy as run, isBusy } from '../../app/busy'
import { errorText } from '../../app/errors'
import { finish, stage, tick } from '../../app/progress'
import { dateTimeText } from '../../app/dates'
import { db } from '../../data/store'
import { addPlayerCopy, copies, copyName, copyStatus, loadCopies } from '../../sync/playerCopy'
import DeviceLock from './DeviceLock.vue'

/** `stamp`: changes after each send, to look again whether the copies are up to date. */
const props = defineProps<{ stamp?: string }>()
const status = ref<{ sent?: string; behind: boolean } | null>(null)
async function look() {
  await loadCopies()
  status.value = copies.value.length ? await copyStatus().catch(() => null) : null
}
onMounted(look)
watch(() => props.stamp, look)
const error = ref('')
async function add() {
  const title = db().meta.title
  if (!(await ask({
    title: `Add a player copy of “${title}”?`,
    text: `“${copyName(title)}” goes in the world list for someone who plays on this computer: only what players may know, always in player mode. What they do there stays there, except a character they put in one of your campaigns: it comes into your world when you open it, read-only.\n\nGM Notes sends it what players may know now, opens it once to fill it, and comes back here. Send now updates it later.`,
    yes: 'Add the player copy',
  }))) return
  await run('add-copy', 'Making the player copy', async () => {
    error.value = ''
    const label = 'A player on this computer'
    try {
      await stage(label, 'Writing the world')
      await addPlayerCopy((n, total) => { if (n === 1) void stage(label, 'Pictures and files', total); void tick(n) })
    } catch (e) { error.value = errorText(e) } finally { finish() }
  })
}
</script>

<template>
  <section class="live-box here-box">
    <h4>A player on this computer</h4>
    <p v-if="copies.length" class="small">
      <template v-for="(c, i) in copies" :key="c.dir">{{ i ? ', ' : '' }}<b>{{ c.title }}</b></template>
      {{ copies.length === 1 ? 'is' : 'are' }} in the world list, in player mode. <b>Send now</b> updates {{ copies.length === 1 ? 'it' : 'them' }} too; the player gets the update when they open it. A character they link to one of your campaigns comes here each time you open this world, as in a live session.
    </p>
    <p v-if="status" class="small" :class="status.behind ? 'warn-text' : 'muted'" role="status">
      <template v-if="status.behind">Behind: players may know more than was last sent{{ status.sent ? ` (${dateTimeText(status.sent)})` : '' }}. Send now to update it.</template>
      <template v-else>Up to date: it has everything players may know (sent {{ dateTimeText(status.sent!) }}).</template>
    </p>
    <!-- by the copies, not the status: a status that couldn't be read mustn't offer a second copy -->
    <template v-if="!copies.length">
      <p class="small">Someone plays on this computer too? Give them a player copy of this world: only what players may know, always in player mode, and their play never lands in your world. No shared folder or network needed.</p>
      <div class="actions"><button type="button" :class="{ 'is-busy': isBusy('add-copy') }" :disabled="isBusy('add-copy')" @click="add">{{ isBusy('add-copy') ? 'Making the player copy…' : 'Add a player on this device' }}</button></div>
    </template>
    <p v-if="error" class="error">{{ error }}</p>
    <DeviceLock />
  </section>
</template>
