<script setup lang="ts">
// A condition's game-icons.net picture (icons/conditions.ts) in the text colour; nothing for an unknown condition.
import { computed } from 'vue'
import { CONDITION_SVG } from '../../icons/conditions'
import { conditionIcon, conditionStyle, conditionTone } from '../../rules/conditionList'
import type { RulesFor } from '../../rules/rules'

/** `who`: the character whose preset's conditions it is (none: the world's default). */
const props = defineProps<{ name: string; who?: RulesFor }>()
const svg = computed(() => CONDITION_SVG[conditionIcon(props.name, props.who) ?? ''])
</script>

<template>
  <svg v-if="svg" class="gi cond-gi" :class="'tone-' + conditionTone(name, who)" :style="conditionStyle(name, who)" viewBox="0 0 512 512" fill="currentColor" aria-hidden="true" v-html="svg.body" />
</template>
