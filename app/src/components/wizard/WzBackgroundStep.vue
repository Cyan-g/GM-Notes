<script setup lang="ts">
// The wizard's background step: the backgrounds as a list (its Origin feat beside each), and the one looked at
// beside it: for the picked one what its traits ask to choose, its Origin feat set up and explained (WzGivenFeat, the
// same as in the Feats step), then its page.
import { term } from '../../rules/rules'
import { draftRules } from '../../character/wizard'
import { computed } from 'vue'
import { backgrounds, originOf, pickOrigin, wizard } from '../../character/wizard'
import { get } from '../../data/store'
import { useDraft } from '../../composables/useDraft'
import WizardPage from '../world/WizardPage.vue'
import WzChooser, { type ChooserItem } from './WzChooser.vue'
import WzTraitChoices from './WzTraitChoices.vue'
import WzGivenFeat from './WzGivenFeat.vue'

const { d } = useDraft()
const items = computed<ChooserItem[]>(() => backgrounds().map(b => ({ id: b.id, label: b.name, hint: pickOrigin() ? '' : get(String(b.fields.originFeat ?? ''))?.name ?? '' })))
const pick = (id: string) => { wizard.d.background = id }
</script>

<template>
  <WzChooser :items="items" :picked="d.background" :label="term('background', draftRules(), 'Plural')" :need="!d.background && items.length > 0" :intro="`Click ${term('background', draftRules(), 'a')} on the left to see what it gives. Clicking takes it.`" :empty="`The world has no ${term('background', draftRules(), 'plural')} for these rules yet; go on without one.`" @pick="pick">
    <template #detail="{ item, picked }">
      <p v-if="!picked" class="small muted wz-ch-hint-line">Click {{ item.label }} on the left to take it.</p>
      <WzTraitChoices v-if="picked" which="background" />
      <!-- its Origin feat: picked in the Feats step under the "Any Origin feat" rule, else set up right here -->
      <p v-if="picked && pickOrigin()" class="small wz-bg-gives">Origin feat: you pick one in the {{ term('feat', draftRules(), 'Plural') }} step.</p>
      <WzGivenFeat v-else-if="picked && originOf(d)" :key="originOf(d)" :feat="originOf(d)!" via="origin">
        <p class="small wz-bg-gives"><b>Origin feat: {{ get(originOf(d)!)?.name }}</b><template v-if="get(item.id)?.fields.originFeatNote"> ({{ get(item.id)?.fields.originFeatNote }})</template></p>
      </WzGivenFeat>
      <WizardPage v-if="get(item.id)" :e="get(item.id)!" :title="item.label" />
    </template>
  </WzChooser>
</template>
