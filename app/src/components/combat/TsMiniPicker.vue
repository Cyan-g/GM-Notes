<script setup lang="ts">
// The TaleSpire mini a fighter is (combat/talespire.ts): a menu of the minis TaleSpire told about (in its initiative
// order, or selected by the GM), each with its HP and place in the order to tell two goblins apart. In the window on an
// opened card; in TaleSpire's panel on the fighter clicked (the panel's one change, made by GM Notes). A player
// character's link is kept on its sheet, for every fight.
import type { Combatant } from '../../model/types'
import Dropdown from '../ui/Dropdown.vue'
import { choicesFor, linkMini, linkOf, miniOf, miniText } from '../../combat/talespire'

defineProps<{ c: Combatant }>()
</script>

<template>
  <Dropdown class="cond-add ts-link" :value="linkOf(c) ?? ''" :aria-label="`${c.name}'s TaleSpire mini`"
            :title="miniOf(c) ? `TaleSpire mini: ${miniOf(c)!.name}` : `Link the TaleSpire mini: the turn follows TaleSpire's, and an enemy's HP is offered from it`"
            @change="linkMini(c, ($event.target as HTMLSelectElement).value || null)">
    <option value="">{{ linkOf(c) ? 'No TaleSpire mini' : 'TaleSpire mini…' }}</option>
    <option v-for="o in choicesFor(c)" :key="o.mini.id" :value="o.mini.id">{{ miniText(o.mini) }}{{ o.takenBy ? ` (now ${o.takenBy}'s)` : '' }}</option>
  </Dropdown>
</template>
