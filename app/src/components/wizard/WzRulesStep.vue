<script setup lang="ts">
// The wizard's first step, once the world has more than one rule preset: which rules the character plays by. Every
// later step follows it (the classes, species and backgrounds of that preset, its score methods, feats, hit points),
// and the character keeps it for good. Picking another preset starts the draft over, keeping the name and story.
import { computed } from 'vue'
import { RULES, activePreset, changedFromDefault, charactersOn, presets } from '../../rules/rules'
import { draftRules, newDraft, wizard } from '../../character/wizard'

const picked = computed(() => draftRules().id)
/** How a preset differs from the standard rules, in a few words. */
const changes = (id: string) => {
  const p = presets.value.find(x => x.id === id)!
  const n = RULES.filter(r => !r.currency && changedFromDefault(p, r.id)).length
  const who = charactersOn(id).length
  return [n ? `${n} rule${n === 1 ? '' : 's'} changed` : 'standard rules', who ? `${who} character${who === 1 ? '' : 's'}` : ''].filter(Boolean).join(' · ')
}
function pick(id: string) {
  if (id === picked.value) return
  const { name, player, looks, story, campaigns } = wizard.d
  wizard.d = { ...newDraft(id), name, player, looks, story, ...(campaigns ? { campaigns } : {}), seen: ['rules'] }
}
</script>

<template>
  <div class="wz-rules">
    <p class="small">The rules this character plays by. Every step after this one follows them, and the character keeps them for good. Picking another one starts the steps over (the name and story stay).</p>
    <div class="rs-options" role="radiogroup" aria-label="Rule preset">
      <label v-for="p in presets" :key="p.id" class="rs-option" :class="{ on: picked === p.id }">
        <input type="radio" name="wz-rules" :checked="picked === p.id" @change="pick(p.id)" />
        <span><b>{{ p.name }}</b><span v-if="p.id === activePreset.id" class="muted small"> · the default</span><br /><span class="muted small">{{ changes(p.id) }}</span></span>
      </label>
    </div>
  </div>
</template>
