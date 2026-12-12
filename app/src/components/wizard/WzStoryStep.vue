<script setup lang="ts">
// The wizard's name and story step: the character's name, its player (in the GM's world), its looks and its story.
import LinkTextarea from '../edit/LinkTextarea.vue'
import { computed } from 'vue'
import { byType, get, playerMode } from '../../data/store'
import { defaultCampaigns, deitiesFor, draftRules, needsDeity, wizard } from '../../character/wizard'
import { alignmentsFor } from '../../rules/rules'
import Dropdown from '../ui/Dropdown.vue'
import ProfChips from '../sheet/ProfChips.vue'
import { useDraft } from '../../composables/useDraft'
import { inputValue as val } from '../../app/dom'

const { d } = useDraft()
// the campaigns it joins: the running one unless picked otherwise
const chosen = computed(() => d.value.campaigns ?? defaultCampaigns())
/** Every campaign, as on the character's Details card: toggle chips up to 6, else chips plus a box. */
const campaignOptions = computed(() => (byType.value.get('campaign') ?? []).map(c => ({ id: c.id, label: c.name })).sort((a, b) => a.label.localeCompare(b.label)))
const setCampaigns = (ids: string[]) => { wizard.d.campaigns = ids }
/** The preset's alignments (none: no alignment). */
const alignments = computed(() => alignmentsFor(draftRules(d.value)))
/** A Priest's deity: the world's deities of the alignment picked (and the one picked, if it no longer fits). */
const deities = computed(() => { const l = deitiesFor(d.value), cur = get(d.value.deity); return cur && !l.includes(cur) ? [...l, cur] : l })
</script>

<template>
  <!-- who: the name big, with player and campaign beside it; then looks and story side by side -->
  <div class="wz-who">
    <label class="wz-name"><span>Name</span><input :class="{ 'wz-todo': !d.name.trim() }" :value="d.name" placeholder="The character's name" @input="wizard.d.name = val($event)" /></label>
    <label v-if="alignments.length" class="wz-player"><span>Alignment</span><Dropdown :value="d.alignment ?? ''" @change="wizard.d.alignment = ($event.target as HTMLSelectElement).value || undefined"><option value="">—</option><option v-for="a in alignments" :key="a" :value="a">{{ a }}</option></Dropdown></label>
    <label v-if="needsDeity(d) && deities.length" class="wz-player" :class="{ 'wz-todo': !d.deity }" :title="d.alignment ? `The world's deities that go with ${d.alignment}` : 'Pick an alignment to see only its deities'"><span>Deity</span><Dropdown :value="d.deity ?? ''" @change="wizard.d.deity = ($event.target as HTMLSelectElement).value || undefined"><option value="">—</option><option v-for="g in deities" :key="g.id" :value="g.id">{{ g.name }}{{ g.fields.alignment ? ` (${g.fields.alignment})` : '' }}</option></Dropdown></label>
    <p v-else-if="needsDeity(d)" class="muted small">The class worships a deity, and the world has none{{ d.alignment ? ` of ${d.alignment}` : '' }} yet.</p>
    <label v-if="!playerMode" class="wz-player"><span>Player</span><input :value="d.player" @input="wizard.d.player = val($event)" /></label>
    <div class="wz-campaigns"><span>Campaign</span>
      <ProfChips v-if="campaignOptions.length <= 6" :values="chosen" :toggles="campaignOptions" @change="setCampaigns" />
      <ProfChips v-else-if="campaignOptions.length" :values="chosen" :suggest="campaignOptions" placeholder="Add a campaign…" @change="setCampaigns" />
      <span v-else class="muted small">none in this world</span>
    </div>
  </div>
  <div class="wz-about">
    <section class="card wz-looks">
      <h3>Looks</h3>
      <div class="wz-looks-grid">
        <label v-for="(v, k) in d.looks" :key="k" :class="{ wide: k === 'clothing' }"><span>{{ k.charAt(0).toUpperCase() + k.slice(1) }}</span><input :value="v" @input="wizard.d.looks = { ...d.looks, [k]: val($event) }" /></label>
      </div>
    </section>
    <section class="card wz-story">
      <h3>Story</h3>
      <LinkTextarea :value="d.story" placeholder="Where they come from, what they want…" aria-label="Story" @input="wizard.d.story = val($event)" />
    </section>
  </div>
</template>
