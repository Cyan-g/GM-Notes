<script setup lang="ts">
// The Equip and Attune buttons for one inventory line. When the character doesn't meet the item's requirements
// (requirements.ts) the button says why (marked, the reason on hover) and asks before turning it on anyway: the rules
// guide, they don't stop the table. Off always works.
import ToggleChip from '../ui/ToggleChip.vue'
import { ask } from '../../app/ask'
import { useReadOnlyShared as useReadOnly } from '../../composables/useReadOnly'
import { computed } from 'vue'
import type { Entry } from '../../model/types'
import { blockedFor, canAttune, canEquip } from '../../character/sheet'
import { editSheet, sheetOf } from '../../character/sheetData'
import { setInUse } from '../../items/gear'
import { noteUndo } from '../../app/undoNote'

const props = defineProps<{ pc: Entry; i: number }>()
/** Nothing changes in a read-only world, nor on a character that's read-only here (a player's, at the GM's). */
const ro = useReadOnly()
const l = computed(() => sheetOf(props.pc)?.inventory[props.i])
const blocked = (key: 'equipped' | 'attuned') => (l.value && !l.value[key] ? blockedFor(props.pc, l.value, key) : undefined)
async function toggle(key: 'equipped' | 'attuned') {
  if (ro.value || !l.value) return
  const why = blocked(key)
  if (why && !(await ask({ title: `${key === 'attuned' ? 'Attune' : 'Equip'} anyway?`, text: `${why}.`, yes: key === 'attuned' ? 'Attune anyway' : 'Equip anyway' }))) return
  let said = ''
  editSheet(props.pc, x => { said = setInUse(x, props.i, key, !x.inventory[props.i][key]) })
  if (said) noteUndo(said)
}
</script>

<template>
  <template v-if="l">
    <ToggleChip v-if="canEquip(l, pc)" :on="!!l.equipped" :class="{ tip: blocked('equipped'), unmet: blocked('equipped') }" :data-tip="blocked('equipped')" :disabled="ro" @toggle="toggle('equipped')">{{ l.equipped ? 'Equipped' : 'Equip' }}</ToggleChip>
    <ToggleChip v-if="canAttune(l, pc)" :on="!!l.attuned" :class="{ tip: blocked('attuned'), unmet: blocked('attuned') }" :data-tip="blocked('attuned')" :disabled="ro" @toggle="toggle('attuned')">{{ l.attuned ? 'Attuned' : 'Attune' }}</ToggleChip>
  </template>
</template>
