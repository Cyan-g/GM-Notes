<script setup lang="ts">
// How a class casts spells, on its Edit page (Class basics), and how a subclass that brings spellcasting casts (an
// Eldritch Knight): the spell slots it uses and, when it casts, its casting ability. `kinds`: the ways offered (a
// subclass: none or third caster).
import { computed } from 'vue'
import type { ClassBasics } from '../../model/types'
import { ABILITY_KEYS, ABILITY_NAME } from '../../model/dnd'
import Dropdown from '../ui/Dropdown.vue'

type Caster = NonNullable<ClassBasics['caster']>
const props = defineProps<{ caster?: Caster; casting?: ClassBasics['casting']; kinds?: Caster[] }>()
const emit = defineEmits<{ 'update:caster': [Caster]; 'update:casting': [ClassBasics['casting']] }>()

const CASTERS: { id: Caster; label: string }[] = [
  { id: 'none', label: 'No spellcasting' }, { id: 'full', label: 'Full caster (Wizard, Cleric…)' }, { id: 'half', label: 'Half caster (Paladin, Ranger)' },
  { id: 'third', label: 'Third caster (Eldritch Knight)' }, { id: 'pact', label: 'Pact Magic (Warlock)' }, { id: 'artificer', label: 'Artificer (half, rounded up)' },
  { id: 'check', label: 'Spellcasting checks, no slots (Shadowdark)' },
]
const offered = computed(() => CASTERS.filter(c => !props.kinds || props.kinds.includes(c.id)))
const casts = computed(() => (props.caster ?? 'none') !== 'none')
</script>

<template>
  <div class="cb-line">
    <Dropdown :value="caster ?? 'none'" aria-label="Spell slots" @change="emit('update:caster', ($event.target as HTMLSelectElement).value as Caster)"><option v-for="c in offered" :key="c.id" :value="c.id">{{ c.label }}</option></Dropdown>
    <Dropdown v-if="casts" :value="casting ?? ''" aria-label="Casting ability" @change="emit('update:casting', (($event.target as HTMLSelectElement).value || undefined) as ClassBasics['casting'])"><option value="">Casting ability…</option><option v-for="a in ABILITY_KEYS" :key="a" :value="a">{{ ABILITY_NAME[a] }}</option></Dropdown>
  </div>
</template>
