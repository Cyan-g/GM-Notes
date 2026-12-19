<script setup lang="ts">
// A fighter's conditions on its initiative strip chip: their pictures, their names on hover, under the rules its card
// uses (combatantRules: a character's own preset, else the fight's).
import { computed } from 'vue'
import type { Combatant } from '../../model/types'
import { combatantRules } from '../../combat/tracker'
import { conditionName } from '../../rules/conditionList'
import ConditionIcon from '../ui/ConditionIcon.vue'

const props = defineProps<{ c: Combatant }>()
const who = computed(() => combatantRules(props.c))
</script>

<template>
  <span v-if="c.conditions.length" class="init-cond" :title="c.conditions.map(x => conditionName(x, who)).join(', ')"><ConditionIcon v-for="x in c.conditions" :key="x" :name="x" :who="who" /></span>
</template>
