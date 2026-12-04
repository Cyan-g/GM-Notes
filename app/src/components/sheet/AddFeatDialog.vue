<script setup lang="ts">
// "＋ Feat" on a character's Edit page: a feat taken outside a level-up (a boon, a GM's gift, a missing one). The same
// pick as the level-up dialog's (feats.ts): the feats by kind, each with what it still needs said beside it but never
// locked (the editor decides), its ability increases on a score table, and the same sheet line written.
import { term } from '../../rules/rules'
import WzChooser, { type ChooserItem } from '../wizard/WzChooser.vue'
import FeatCard from '../world/FeatCard.vue'
import FeatScoreTable from './FeatScoreTable.vue'
import { computed, ref } from 'vue'
import { useDialog } from '../../composables/useDialog'
import type { CharacterSheet, Entry } from '../../model/types'
import { byType, get } from '../../data/store'
import { totalLevel } from '../../model/classes'
import { ABILITY_KEYS, profBonus } from '../../model/dnd'
import { bonusApplied, type BonusChoice } from '../../character/abilityBonus'
import { castingAbility, maxHpOf, spellStats } from '../../character/sheet'
import { gearTotals, scoreWith } from '../../character/effects'
import { featBonusFor } from '../../character/species'
import { applyFeat, featGroups, featLacks } from '../../character/feats'
import { featsAllowed } from '../../rules/rules'
import { editSheet } from '../../character/sheetData'

const props = defineProps<{ pc: Entry; s: CharacterSheet }>()
const emit = defineEmits<{ close: [] }>()
const level = computed(() => totalLevel(props.pc))
const scoreNow = (a: string) => scoreWith(props.s, a as (typeof ABILITY_KEYS)[number], gearTotals(props.s))
/** Every feat, Epic Boons too (a GM can give one at any level), by kind. */
const groups = computed(() => featGroups(true, true, props.pc))
/** The Ruleset allows the Ability Score Improvement only: said, not enforced (the editor decides). */
const asiOnly = computed(() => !featsAllowed(props.pc))
/** Why each feat doesn't fit yet, worked out once per render of the list. */
const lacksAll = computed(() => new Map((byType.value.get('feat') ?? []).map(f => [f.id, featLacks(props.pc, props.s, f, level.value, a => scoreNow(a))])))
const lacks = (f: Entry) => lacksAll.value.get(f.id) ?? featLacks(props.pc, props.s, f, level.value, a => scoreNow(a))
/** Every feat as a row of the chooser (the creator's list with the card beside it), by kind; what it still needs as
 * its hint (said, never locked). */
const items = computed<ChooserItem[]>(() => groups.value.flatMap(g => g.list.map(f => ({ id: f.id, label: f.name, group: g.label, hint: lacks(f) || undefined }))))
const feat = ref('')
const picked = computed(() => get(feat.value || undefined))
const choice = ref<BonusChoice>({ picks: [] })
const bonus = computed(() => featBonusFor(picked.value, props.s.saves))
const castNow = computed(() => castingAbility(props.pc, props.s))
const spellNow = computed(() => (castNow.value ? spellStats(props.pc, castNow.value) : undefined))
const baseScores = computed(() => Object.fromEntries(ABILITY_KEYS.map(a => [a, props.s.abilities[a] ?? 10])) as Record<(typeof ABILITY_KEYS)[number], number>)
function pick(id: string) { feat.value = id; choice.value = { picks: [] } }
function take() {
  const f = picked.value
  if (!f) return
  const add = bonusApplied(bonus.value, choice.value)
  editSheet(props.pc, s => applyFeat(s, f, add, f.fields.category === 'Epic Boon'))
  emit('close')
}
// the dialog frame: focus in and back, Tab kept inside, Esc and a click beside it (composables/useDialog)
const dlg = ref<HTMLElement>()
const { requestClose } = useDialog(dlg, () => { emit('close') }, { dirty: () => !!feat.value, ask: 'Close it? The feat picked here isn\u2019t added.' })
</script>

<template>
  <Teleport to="body">
    <div class="modal-back" @mousedown.self="requestClose">
      <div ref="dlg" class="modal add-feat-modal" role="dialog" :aria-label="`Add ${term('feat', pc, 'a')}`">
        <header class="modal-head">
          <h2>Add {{ term('feat', pc, 'a') }}</h2>
          <span class="spacer" />
          <button class="x" title="Close (Esc)" @click="emit('close')"><Ico n="close" /></button>
        </header>
        <p v-if="asiOnly" class="small muted">This world's Ruleset allows the Ability Score Improvement only at level-up; here any feat can be added.</p>
        <WzChooser :items="items" :picked="feat || null" :label="term('feat', pc, 'Plural')" intro="Click one on the left to see what it does; clicking picks it." @pick="pick">
          <template #detail="{ item }">
            <FeatCard v-if="get(item.id)" :e="get(item.id)!" title />
          </template>
        </WzChooser>
        <template v-if="picked">
          <!-- what it still needs: said, not enforced -->
          <p v-if="lacks(picked)" class="small warn-text">Doesn't fit yet: {{ lacks(picked) }}. It can be added anyway.</p>
          <FeatScoreTable v-if="bonus" :key="feat" v-model="choice" :bonus="bonus" :before="baseScores" :s="s" :prof="profBonus(level)" :level="level"
                          :hp="maxHpOf(s)" :casting="castNow" :spell="spellNow" />
          <p class="muted small">Choices it asks for are made in its line under Features &amp; traits.</p>
        </template>
        <footer class="lu-foot"><span class="spacer" /><button @click="emit('close')">Cancel</button><button class="primary" :disabled="!picked" @click="take">Add {{ picked?.name ?? 'feat' }}</button></footer>
      </div>
    </div>
  </Teleport>
</template>
