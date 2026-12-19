<script setup lang="ts">
// After a sync: what was changed on two devices before they talked (the newer change was kept; the other version is
// in the entry's History, on this device when this one's lost, on the other one when it won), and what the data check
// left out of the other device's changes (data/admit.ts).
import { computed } from 'vue'
import { devices } from '../../devicesync/devices'
import { get } from '../../data/store'
import EntryLink from '../entry/EntryLink.vue'

const list = computed(() => {
  const seen = new Map<string, (typeof devices.conflicts)[number]>()
  for (const c of devices.conflicts) seen.set(`${c.kind}:${c.key}`, c)
  return [...seen.values()]
})
const leftOut = computed(() => [...new Map(devices.leftOut.map(p => [`${p.device}|${p.where}|${p.message}`, p])).values()])
const close = () => { devices.conflicts.splice(0); devices.leftOut.splice(0) }
</script>

<template>
  <div v-if="list.length || leftOut.length" class="sync-notice" role="status">
    <template v-if="list.length">
      <p class="small"><b>Changed on two devices</b> before they synced; the newer change was kept:</p>
      <ul class="small">
        <li v-for="c in list.slice(0, 8)" :key="`${c.kind}:${c.key}`">
          <EntryLink v-if="c.kind === 'entry' && get(c.key)" :id="c.key" /><span v-else>{{ c.name }}</span>
          <span class="muted"> · {{ c.kept === 'here' ? 'this device\'s' : `${c.device}'s` }} version kept{{ c.kind === 'entry' && c.kept === 'theirs' ? ', yours is in its History' : '' }}</span>
        </li>
        <li v-if="list.length > 8" class="muted">and {{ list.length - 8 }} more</li>
      </ul>
    </template>
    <template v-if="leftOut.length">
      <p class="small"><b>Left out as damaged</b>; an entry that couldn't be read stays as it was here:</p>
      <ul class="small">
        <li v-for="p in leftOut.slice(0, 8)" :key="`${p.device}|${p.where}|${p.message}`">
          {{ p.where }} {{ p.message }}<span class="muted"> · from {{ p.device }}{{ p.serious ? ', not taken' : '' }}</span>
        </li>
        <li v-if="leftOut.length > 8" class="muted">and {{ leftOut.length - 8 }} more</li>
      </ul>
    </template>
    <button type="button" class="chip-btn" @click="close">OK</button>
  </div>
</template>
