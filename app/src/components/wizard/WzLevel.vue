<script setup lang="ts">
// The character's level in the creator: what the class gives, its spells, feats and hit points follow it. In the
// step's head on a computer (CharacterWizard); on the Class step, above the classes, on a phone (WzClassStep).
import { draftRules, wizard } from '../../character/wizard'
import { levelCap } from '../../rules/rules'
import { inputNumberOr } from '../../app/dom'

function set(ev: Event) {
  wizard.d.level = inputNumberOr(ev, 1, { min: 1, max: levelCap(draftRules()), whole: true })
}
</script>

<template>
  <label class="wz-head-level" title="The character's level: what the class gives, its spells, feats and hit points follow it">Level
    <input type="number" min="1" :max="levelCap(draftRules())" :value="wizard.d.level" @change="set" /></label>
</template>
