<script setup lang="ts">
// A stat block as printed: name, size and type, AC, HP, speed, the abilities, the lines (saves to challenge), traits and
// the action sections; only what's filled in shows. `blockStyle`: the style of the preset it's for (statStyle.ts): a
// Shadowdark block shows only what that style has, its speed as written, its alignment written out, its modifiers in
// the ability row (also a 5e block's when it has no scores), its level where Challenge would be, "Immune to morale
// checks" among the traits, and its description at the end.
import { computed } from 'vue'
import type { Feature, Statblock } from '../../model/types'
import { featureText, legendaryIntro, legendaryResistanceFeature, spellcastingFeature, speedText } from '../../combat/creatures'
import { inStyle, type BlockStyle } from '../../combat/statStyle'
import MarkdownView from '../entry/MarkdownView.vue'
import { renderInline } from '../../text/markdown'
import ConditionIcon from '../ui/ConditionIcon.vue'
import { ABILITY_KEYS, mod, signed } from '../../model/dnd'

/** `noTitle`: on the creature's own page, where the page's title already says its name. */
const props = defineProps<{ sb: Statblock; name: string; noTitle?: boolean; blockStyle?: BlockStyle }>()
const modText = (v: number) => signed(mod(v), '-')
const short = computed(() => props.blockStyle === 'short')
const MORALE = /immune to morale/i
/** Shadowdark writes alignment as a letter. */
const ALIGNMENT: Record<string, string> = { L: 'Lawful', N: 'Neutral', C: 'Chaotic' }
/** What shows: the style's fields; a Shadowdark block's alignment written out and its morale as a trait. */
const s = computed<Statblock>(() => {
  const b = inStyle(props.sb, props.blockStyle ?? '5e')
  if (!short.value) return b
  const traits = [...(b.traits ?? [])]
  if (b.noMorale && !traits.some(t => MORALE.test(`${t.name} ${t.text}`))) traits.push({ name: 'Immune to morale checks', text: '' })
  return { ...b, ...(b.alignment ? { alignment: ALIGNMENT[b.alignment.trim().toUpperCase()] ?? b.alignment } : {}), ...(traits.length ? { traits } : {}) }
})
/** The modifiers alone, where there are no scores. */
const mods = computed(() => (!s.value.abilities && s.value.mods && Object.values(s.value.mods).some(v => v != null) ? s.value.mods : undefined))
/** A block with nothing in it yet (its edit preview). */
const empty = computed(() => !Object.keys(s.value).length)
const lines = computed(() => {
  const b = s.value
  return ([
    ['Saving Throws', b.saves], ['Skills', b.skills], ['Damage Vulnerabilities', b.vulnerabilities], ['Damage Resistances', b.resistances],
    ['Damage Immunities', b.immunities], ['Condition Immunities', b.conditionImmunities],
    ['Senses', b.senses], ['Languages', b.languages], ['Challenge', b.cr], ['Level', b.level != null ? String(b.level) : undefined],
  ] as [string, string | undefined][]).filter(([, v]) => v)
})
// the parts, with what the app writes from the numbers: Legendary Resistance among the traits, Spellcasting after the
// actions, the legendary actions' opening line; an attack's text from its ability and proficiency
const sections = computed(() => {
  const sb = s.value, lr = legendaryResistanceFeature(sb, props.name), sc = spellcastingFeature(sb, props.name)
  return ([
    ['', [...(sb.traits ?? []), ...(lr ? [lr] : [])], ''], ['Actions', [...(sb.actions ?? []), ...(sc ? [sc] : [])], ''], ['Bonus Actions', sb.bonusActions ?? [], ''],
    ['Reactions', sb.reactions ?? [], ''], ['Legendary Actions', sb.legendary ?? [], legendaryIntro(sb, props.name)], ['Lair Actions', sb.lair ?? [], sb.lair?.length ? 'On initiative count 20 (losing initiative ties), it can take one lair action.' : ''],
  ] as [string, Feature[], string][]).filter(([, f]) => f.length)
})
const onlyAbilities = computed(() => !empty.value && Object.keys(s.value).every(k => ['abilities', 'hp', 'ac'].includes(k)))
/** Nothing filled in: every score still 10 and no HP or AC. Shown as nothing rather than as real numbers. */
const blank = computed(() => onlyAbilities.value && s.value.hp == null && s.value.ac == null && (!s.value.abilities || ABILITY_KEYS.every(a => Number(s.value.abilities![a]) === 10)))
</script>

<template>
  <div v-if="!blank" class="statblock" :class="{ compact: onlyAbilities }">
    <template v-if="!onlyAbilities">
      <h3 v-if="!noTitle" class="entry-name">{{ name }}</h3>
      <div class="sb-sub" v-if="s.size || s.creatureType || s.alignment">
        {{ [[s.size, s.creatureType].filter(Boolean).join(' '), s.alignment].filter(Boolean).join(', ') }}
      </div>
      <hr />
    </template>
    <!-- a note alone when there's no number: a formula (a Ranger's beast: "13 plus your Wisdom modifier") -->
    <div class="sb-line" v-if="s.ac != null || s.acNote"><b>Armor Class</b> <template v-if="s.ac != null">{{ s.ac }}<template v-if="s.acNote"> ({{ s.acNote }})</template></template><template v-else>{{ s.acNote }}</template></div>
    <div class="sb-line" v-if="s.hp != null || s.hitDice"><b>Hit Points</b> <template v-if="s.hp != null">{{ s.hp }}<template v-if="s.hitDice"> ({{ s.hitDice }})</template></template><template v-else>{{ s.hitDice }}</template></div>
    <div class="sb-line" v-if="s.speed"><b>Speed</b> {{ short ? s.speed : speedText(s.speed) }}</div>
    <template v-if="mods">
      <hr />
      <div class="sb-abilities">
        <div v-for="a in ABILITY_KEYS" :key="a"><b>{{ a.toUpperCase() }}</b><span>{{ signed(mods[a] ?? 0, '-') }}</span></div>
      </div>
    </template>
    <template v-else-if="s.abilities">
      <hr v-if="!onlyAbilities" />
      <div class="sb-abilities">
        <div v-for="a in ABILITY_KEYS" :key="a"><b>{{ a.toUpperCase() }}</b><span>{{ s.abilities[a] }} ({{ modText(s.abilities[a]) }})</span></div>
      </div>
    </template>
    <template v-if="lines.length">
      <hr />
      <div class="sb-line" v-for="[k, v] in lines" :key="k"><b>{{ k }}</b>{{ ' ' }}<template v-if="k === 'Condition Immunities'"><template v-for="(w, i) in v!.split(/\s*[,;]\s*/)" :key="i">{{ i ? ', ' : '' }}<span class="cond-word"><ConditionIcon :name="w" />{{ w }}</span></template></template><template v-else>{{ v }}</template></div>
    </template>
    <template v-for="[title, feats, intro] in sections" :key="title">
      <h4 v-if="title">{{ title }}</h4>
      <p v-if="intro" class="sb-feat sb-intro">{{ intro }}</p>
      <div v-for="(f, i) in feats" :key="i" class="sb-feat"><b><i>{{ f.name }}.</i></b> <MarkdownView v-if="/\n/.test(featureText(s, f))" class="sb-md" :source="featureText(s, f)" /><span v-else v-html="renderInline(featureText(s, f))" /></div>
    </template>
    <p v-if="empty" class="muted small">Nothing filled in yet.</p>
    <p v-if="s.description" class="sb-desc">{{ s.description }}</p>
  </div>
</template>
