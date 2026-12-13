<script setup lang="ts">
// Numbered steps, the same wherever something goes step by step: a number each (a tick once it's done), its name, and
// a note under it if there is one (what's chosen there, what's still to choose). `at` is the step being done. In a row
// (Add a device's three steps), or `list`: a tappable row each that goes to that step (the character creator's Steps
// page on a phone). Plain names count as done before `at`; steps given as objects say it themselves.
import { computed } from 'vue'

export interface TrackStep { label: string; note?: string; done?: boolean; open?: boolean }
const props = defineProps<{ steps: (string | TrackStep)[]; at: number; list?: boolean; label?: string }>()
const emit = defineEmits<{ go: [i: number] }>()
const all = computed<TrackStep[]>(() => props.steps.map((s, i) => (typeof s === 'string' ? { label: s, done: i < props.at } : s)))
</script>

<template>
  <ol class="step-track" :class="{ list }" :aria-label="label ?? 'Steps'">
    <li v-for="(s, i) in all" :key="i" :class="{ done: s.done, now: i === at, open: s.open }" :aria-current="i === at ? 'step' : undefined">
      <button v-if="list" type="button" class="track-go" @click="emit('go', i)">
        <span class="track-num"><Ico v-if="s.done" n="done" /><template v-else>{{ i + 1 }}</template></span>
        <span class="track-text"><span>{{ s.label }}</span><small v-if="s.note" class="track-note">{{ s.note }}</small></span>
      </button>
      <template v-else><span class="track-num"><Ico v-if="s.done" n="done" /><template v-else>{{ i + 1 }}</template></span>{{ s.label }}</template>
    </li>
  </ol>
</template>
