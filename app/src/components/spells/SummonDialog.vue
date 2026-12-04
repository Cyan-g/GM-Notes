<script setup lang="ts">
// Casting a spell that calls one of several creatures (Summon Fiend: Demon, Devil or Yugoloth): the player picks it,
// with its stat block at the slot's level beside the list. A spell that calls a number of them (Animate Dead) asks how
// many of each instead, its count at this level said as a guide, not enforced.
import { computed, ref } from 'vue'
import type { Entry } from '../../model/types'
import { useDialog } from '../../composables/useDialog'
import { summonCount, summonStats, summonsOf, type SummonPick } from '../../combat/summons'
import Statblock from '../combat/Statblock.vue'

const props = defineProps<{ spell: Entry; level: number; attack?: number; dc?: number; inFight?: boolean }>()
const emit = defineEmits<{ close: []; summon: [picks: SummonPick[]] }>()
const dlg = ref<HTMLElement>()
useDialog(dlg, () => emit('close'))

const list = computed(() => summonsOf(props.spell))
const count = computed(() => summonCount(props.spell, props.level))
const picked = ref(list.value[0]?.id ?? '')
/** How many of each (a counted spell): all on the first at first. */
const many = ref<Record<string, number>>(Object.fromEntries(list.value.map((e, i) => [e.id, i === 0 ? count.value ?? 1 : 0])))
const total = computed(() => Object.values(many.value).reduce((a, b) => a + (Number(b) || 0), 0))
const shown = ref(picked.value)
const shownEntry = computed(() => list.value.find(e => e.id === shown.value))
const stats = computed(() => summonStats(shownEntry.value, { level: props.level, attack: props.attack, dc: props.dc }))
const ord = (n: number) => n + (['th', 'st', 'nd', 'rd'][(n % 100 - 20) % 10] || ['th', 'st', 'nd', 'rd'][n % 100] || 'th')

function pick(e: Entry) { picked.value = e.id; shown.value = e.id }
function go() {
  const picks = count.value != null
    ? list.value.map(e => ({ creature: e.id, n: Math.max(0, Math.floor(Number(many.value[e.id]) || 0)) })).filter(p => p.n > 0)
    : [{ creature: picked.value, n: 1 }]
  if (picks.length) emit('summon', picks)
}
</script>

<template>
  <Teleport to="body">
    <div class="modal-back" @mousedown.self="emit('close')">
      <div ref="dlg" class="modal summon-modal" role="dialog" :aria-label="`Cast ${spell.name}`">
        <header class="modal-head">
          <h2>{{ spell.name }} <span class="muted small">at {{ ord(level) }} level</span></h2>
          <span class="spacer" />
          <button class="x" title="Close (Esc)" @click="emit('close')"><Ico n="close" /></button>
        </header>
        <p class="muted small">
          <template v-if="count != null">How many of each? At this level the spell calls {{ count }}.</template>
          <template v-else>Which one answers the call?</template>
          It joins the Companions tab<template v-if="inFight"> and the fight, right after you</template>.
        </p>
        <div class="summon-body">
          <ul class="summon-list">
            <li v-for="e in list" :key="e.id" :class="{ on: count == null ? picked === e.id : !!many[e.id], shown: shown === e.id }">
              <label v-if="count == null"><input type="radio" name="summon-pick" :checked="picked === e.id" @change="pick(e)" /> {{ e.name }}</label>
              <template v-else>
                <input v-model.number="many[e.id]" type="number" min="0" class="summon-n" :aria-label="`How many ${e.name}`" @focus="shown = e.id" />
                <button type="button" class="link-btn" @click="shown = e.id">{{ e.name }}</button>
              </template>
            </li>
          </ul>
          <div class="summon-stats">
            <Statblock v-if="stats && shownEntry" :sb="stats" :name="shownEntry.name" />
            <p v-else class="muted small">This creature has no stat block yet.</p>
          </div>
        </div>
        <footer class="lu-foot">
          <span v-if="count != null && total !== count" class="muted small">{{ total }} picked; the spell calls {{ count }}.</span>
          <span class="spacer" />
          <button @click="emit('close')">Cancel</button>
          <button class="primary" :disabled="count != null ? !total : !picked" @click="go">Cast and summon</button>
        </footer>
      </div>
    </div>
  </Teleport>
</template>
