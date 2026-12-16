<script setup lang="ts">
// The character creation wizard (wizard.ts): step by step from class and level to a finished character with sheet,
// spellbook and inventory. Steps can be visited in any order; each says what it still needs, and the summary makes the
// character. Uses what the world has: its classes, species, backgrounds, feats, spells and items. Each step is its
// own component (components/wizard); this is the frame around them. The card fits the window: the steps, the step's
// title with Back and Next stay at its top, the step scrolls below them (a list and its details each on their own),
// and the character so far is beside it (WzStats; a strip in a narrow window). What's still to pick is outlined in
// accent (.wz-todo), and "Next open pick" goes to the first one (openPicks.ts). Next lights up once the step has nothing
// open; while something is, its first press goes there instead, and a second moves on (it guides, never blocks).
// With nothing chosen yet it opens on a start page: the guide, or straight to a blank sheet with just a name.
// On a phone (`phone`, shell.ts) it's one column, one thing at a time, under one row of its own in place of the app's
// top bar (html.wz-own-bar): Close (the draft is kept) · "4/15 Species" (opens the Steps page) and what's still to choose
// there (goes to it; just the number on a narrow phone, where Back is just its arrow too) · the character's name (its
// icon on a very narrow one) (the character so far as a page) · Back · Next, with the progress as a line
// under the row. A list's choice open as a page puts its own Back and Take in the row (#wz-row-tools, WzChooser). The
// level is set on the Class step there.
import InTopBar from '../components/ui/InTopBar.vue'
import { ask } from '../app/ask'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { draftEmpty, makeBlankCharacter, resetWizard, steps, wizard, type Step } from '../character/wizard'
import { subclassLevelOf } from '../character/classRules'
import { levelCap } from '../rules/rules'
import { phone } from '../app/shell'
import { playerMode } from '../data/store'
import { setCurrent } from '../character/sheet'
import { go, goBack, hrefEntry, nav } from '../app/router'
import AppIcon from '../components/ui/AppIcon.vue'
import WzStep from '../components/wizard/WzStep.vue'
import WzLevel from '../components/wizard/WzLevel.vue'
import WzStats from '../components/wizard/WzStats.vue'
import StepTrack from '../components/ui/StepTrack.vue'
import EntryPopup from '../components/entry/EntryPopup.vue'
import { goToOpen, openPicked } from '../components/wizard/openPicks'

const d = computed(() => wizard.d)
const all = computed(() => steps(d.value))
const step = computed(() => all.value.find(s => s.id === wizard.step) ?? all.value[0])
// a step is ticked when nothing's open there and it was looked at (or something was chosen there); the summary never
watch(() => step.value.id, id => { if (!(wizard.d.seen ?? []).includes(id)) wizard.d.seen = [...(wizard.d.seen ?? []), id] }, { immediate: true })
const isDone = (s: Step, i: number) => !s.open.length && i < all.value.length - 1 && ((wizard.d.seen ?? []).includes(s.id) || !!s.chosen && !['gear', 'hp'].includes(s.id))
const at = computed(() => all.value.findIndex(s => s.id === step.value.id))
/** The step whose open picks Next has shown once already: its next press moves on. */
const nudged = ref('')
watch(() => wizard.step, () => { nudged.value = '' })
function move(by: number) {
  if (by > 0 && step.value.open.length && nudged.value !== step.value.id) { nudged.value = step.value.id; if (nextOpen()) return }
  const s = all.value[at.value + by]
  if (s) { wizard.step = s.id; area.value?.scrollTo(0, 0); if (phone.value) window.scrollTo(0, 0) }
}
/** The step's scrolling part, and the first thing in it still to pick (on a phone maybe on the picked one's page). */
const area = ref<HTMLElement | null>(null)
const nextOpen = () => goToOpen(area.value) || openPicked()
// only the first open pick of the step is marked in the accent (.wz-next); the others wait with a faint mark, so six
// score boxes and every tab aren't all orange at once
let marking = 0
function markNext() {
  marking = 0
  const all = area.value ? [...area.value.querySelectorAll<HTMLElement>('.wz-todo')] : []
  all.forEach((el, i) => el.classList.toggle('wz-next', i === 0))
}
const watcher = new MutationObserver(() => { if (!marking) marking = requestAnimationFrame(markNext) })
// the steps' area comes and goes (the start page has none): watched whenever it's there
watch(area, el => {
  watcher.disconnect()
  if (el) { watcher.observe(el, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] }); markNext() }
}, { flush: 'post' })
onBeforeUnmount(() => watcher.disconnect())
/** The steps that show the character's numbers themselves: no panel beside them. */
// the open step stays in view in the step bar (it scrolls sideways on a narrow window)
watch(() => wizard.step, () => { void nextTick(() => document.querySelector('.wizard-steps .wz-step.on')?.scrollIntoView({ inline: 'nearest', block: 'nearest' })) })
// the character so far, beside every step but the summary (it used to vanish on two steps, so the page's width jumped)
const stats = computed(() => step.value.id !== 'summary')
/** A link to an entry clicked in the creator: shown in a pop-up, the creator stays (a new tab or window still opens the page). */
const popup = ref<string | null>(null)
function linkClick(ev: MouseEvent) {
  if (ev.button !== 0 || ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.altKey) return
  const a = (ev.target as HTMLElement).closest?.('a[href^="#/e/"]') as HTMLAnchorElement | null
  if (!a) return
  const id = decodeURIComponent(a.getAttribute('href')!.split('/')[2] ?? '')
  if (!id) return
  ev.preventDefault()
  popup.value = id
}
// A draft above the Ruleset's highest level comes down to it.
watch(levelCap, c => { if (wizard.d.level > c) wizard.d.level = c }, { immediate: true })
// A level below the subclass's level has no subclass.
watch(() => d.value.level, () => { if (d.value.level < subclassLevelOf(d.value.cls)) wizard.d.subclass = undefined })
/** The Spells step's name filter. */
const spellFilter = ref('')
async function startOver() { if (await ask({ title: 'Start over?', text: 'Everything chosen so far is cleared.', yes: 'Start over', danger: true })) resetWizard() }
// ---- the start page ----
const starting = computed(() => !wizard.started && draftEmpty(d.value))
const blankName = ref('')
/** On a phone: the blank sheet's name field shows once its button is tapped. */
const blankOpen = ref(false)
function startGuide() { wizard.started = true; wizard.step = steps(wizard.d)[0].id }
function makeBlank() {
  const e = makeBlankCharacter(blankName.value)
  if (playerMode.value) setCurrent(e.id)
  blankName.value = ''
  go(hrefEntry(e.id, true))
}
// ---- on a phone: the step, the Steps page or the character so far, one at a time ----
const view = ref<'step' | 'steps' | 'character'>('step')
watch(() => wizard.step, () => { view.value = 'step' })
function show(v: 'steps' | 'character') { view.value = view.value === v ? 'step' : v; window.scrollTo(0, 0) }
/** How far along: the steps done, of all but the summary. */
const progress = computed(() => Math.round((100 * all.value.filter((s, i) => isDone(s, i)).length) / Math.max(1, all.value.length - 1)))
const track = computed(() => all.value.map((s, i) => ({ label: s.label, done: isDone(s, i), open: !!s.open.length,
  note: s.open.length ? `${s.open.length} to choose: ${s.open.join(', ')}` : s.chosen })))
function goStep(i: number) { const s = all.value[i]; if (s) { wizard.step = s.id; view.value = 'step'; window.scrollTo(0, 0) } }
// the creator's row takes the app's top bar's place while a step is open
const ownBar = computed(() => phone.value && !starting.value)
watch(ownBar, v => document.documentElement.classList.toggle('wz-own-bar', v), { immediate: true })
onBeforeUnmount(() => document.documentElement.classList.remove('wz-own-bar'))
/** Close: back to the page before (the draft stays for next time). */
function closeCreator() { if (nav.canBack) goBack(); else go('#/') }
</script>

<template>
  <div class="wizard-page" @click="linkClick">
    <EntryPopup v-if="popup" :id="popup" follow teleport class="entry-modal" @close="popup = null" />
    <header class="list-head">
      <InTopBar><h1><span class="icon"><AppIcon type="pc" /></span>New character</h1></InTopBar>
      <span v-if="!starting && !phone" class="muted small">Step by step; every step can be changed until the character is made.
        <button class="link-btn" @click="startOver">Start over</button></span>
    </header>

    <!-- the start page on a phone: two big buttons, the guide first; the blank sheet asks for its name once tapped -->
    <div v-if="starting && phone" class="wz-start-phone">
      <button type="button" class="primary wz-big" @click="startGuide"><b>Step by step</b>
        <small>Class, species, background, scores, skills, equipment and spells, one at a time. The world's rules apply.</small></button>
      <button type="button" class="wz-big" :aria-expanded="blankOpen" @click="blankOpen = !blankOpen"><b>Just a blank sheet</b>
        <small>Only a name; fill in the rest yourself on its Edit page.</small></button>
      <form v-if="blankOpen" class="wz-start-blank" @submit.prevent="makeBlank">
        <input v-model="blankName" type="text" placeholder="Name" aria-label="The character's name" />
        <button type="submit" class="primary">Make the sheet</button>
      </form>
    </div>

    <!-- the start page: the guide, or a blank sheet with just a name -->
    <div v-else-if="starting" class="wz-start">
      <section class="card wz-start-card">
        <h2>Guided</h2>
        <p>Step by step through class, species, background, ability scores, proficiencies, features, feats, equipment and spells.
          The world's rules apply, every choice says what it does, and what's still open is marked.</p>
        <p class="muted small">Every step can be changed until the character is made.</p>
        <span class="spacer" />
        <button type="button" class="primary" @click="startGuide">Start the guide →</button>
      </section>
      <section class="card wz-start-card">
        <h2>Straight to the sheet</h2>
        <p>A blank character sheet with just a name. Fill in class, scores, skills and the rest yourself on its Edit page;
          no rules check what goes in.</p>
        <span class="spacer" />
        <form class="wz-start-blank" @submit.prevent="makeBlank">
          <input v-model="blankName" type="text" placeholder="Name" aria-label="The character's name" />
          <button type="submit">Make the sheet</button>
        </form>
      </section>
    </div>

    <!-- a phone: the creator's row (in the top bar's place), then the step, or the Steps page, or the character -->
    <div v-else-if="phone" class="wz-phone">
      <nav class="wz-prow" aria-label="Creator">
        <button type="button" class="bar-icon wz-prow-close" aria-label="Close the creator (the draft is kept)" title="Close (the draft is kept)" @click="closeCreator">✕</button>
        <span class="wz-prow-nav">
          <button type="button" class="wz-prow-step" :aria-expanded="view === 'steps'" :title="step.chosen ? `${step.label}: ${step.chosen}` : `Step ${at + 1} of ${all.length}`" @click="show('steps')">
            <b>{{ at + 1 }}/{{ all.length }}</b> <span class="wz-prow-label">{{ step.label }}</span> <Ico n="caret" /></button>
          <button v-if="step.open.length && view === 'step'" type="button" class="wz-prow-open" :title="`Still to choose here: ${step.open.join(', ')}`" :aria-label="`${step.open.length} to choose here`" @click="nextOpen">{{ step.open.length }}<span class="wz-prow-word"> to choose</span></button>
          <button type="button" class="wz-prow-char" :aria-pressed="view === 'character'" title="The character so far" :aria-label="`${d.name.trim() || 'Character'}: the character so far`" @click="show('character')"><AppIcon type="pc" class="wz-prow-char-ico" /><span class="wz-prow-char-name">{{ d.name.trim() || 'Character' }}</span></button>
          <span class="wz-prow-go">
            <button v-if="view !== 'step'" type="button" class="primary wz-prow-return" @click="view = 'step'">Back to {{ step.label }}</button>
            <template v-else>
              <button type="button" :disabled="!at" aria-label="Back" @click="move(-1)">‹<span class="wz-prow-word"> Back</span></button>
              <button v-if="at < all.length - 1" type="button" :class="{ primary: !step.open.length }" :aria-label="`Next: ${all[at + 1].label}`" @click="move(1)">Next<span class="wz-prow-next">: {{ all[at + 1].label }}</span> ›</button>
            </template>
          </span>
        </span>
        <span id="wz-row-tools" class="wz-prow-tools" />
        <span class="wz-ptrack" aria-hidden="true"><span :style="{ width: `${progress}%` }" /></span>
      </nav>
      <section v-if="view === 'steps'" class="wz-ppage" aria-label="Steps">
        <StepTrack list :steps="track" :at="at" @go="goStep" />
        <p class="small muted">Every step can be changed until the character is made. <button type="button" class="link-btn" @click="startOver">Start over</button></p>
      </section>
      <section v-else-if="view === 'character'" class="wz-ppage" aria-label="The character so far"><WzStats /></section>
      <div v-else ref="area" class="wz-area wz-parea">
        <WzStep v-model:filter="spellFilter" :id="step.id" :open="all.flatMap(s => s.open)" />
      </div>
    </div>

    <div v-else class="wizard-grid">
      <section class="card wizard-body">
        <!-- the steps across the top, and the step's title with Back and Next: they stay in view together -->
        <div class="wizard-top">
        <nav class="wizard-steps" aria-label="Steps">
          <button v-for="(s, i) in all" :key="s.id" type="button" class="wz-step" :class="{ on: s.id === step.id, done: isDone(s, i), small: isDone(s, i) && s.id !== step.id }"
                  :aria-current="s.id === step.id ? 'step' : undefined" :title="s.open.length ? `Still to choose: ${s.open.join(', ')}` : s.chosen ? `${s.label}: ${s.chosen}` : undefined" @click="wizard.step = s.id">
            <span class="wz-dot"><Ico v-if="isDone(s, i)" n="done" /><template v-else>{{ i + 1 }}</template></span>
            <span class="wz-step-text"><span>{{ s.label }}</span>
              <small v-if="s.open.length" class="wz-chosen wz-to-choose">{{ s.open.length }} to choose</small>
              <!-- a finished step shrinks to its tick and name (the choice on hover): all the steps fit in one row -->
              <small v-else-if="s.chosen && !(isDone(s, i) && s.id !== step.id)" class="wz-chosen">{{ s.chosen }}</small></span>
          </button>
        </nav>
        <!-- the step's title, the level (it changes what most steps offer) and what's still to choose here -->
        <div class="wizard-head">
          <h2>{{ step.label }}</h2>
          <WzLevel />
          <span v-if="step.open.length" class="wz-head-open small" :title="`Still to choose here: ${step.open.join(', ')}`">Still to choose: {{ step.open.join(', ') }}</span>
          <span class="wz-nav">
            <button v-if="step.open.length" type="button" class="link-btn wz-next-open" :title="`Still to choose here: ${step.open.join(', ')}`" @click="nextOpen">Next open pick ↓</button>
            <button type="button" :disabled="!at" @click="move(-1)">← Back</button>
            <button v-if="at < all.length - 1" type="button" :class="{ primary: !step.open.length }"
                    :title="step.open.length ? `Still to choose here: ${step.open.join(', ')} (you can come back to it)` : undefined" @click="move(1)">Next: {{ all[at + 1].label }} →</button>
          </span>
        </div>
        </div>
        <WzStats v-if="stats" strip class="wz-strip-only" />
        <div class="wz-main" :class="{ 'with-stats': stats }">
        <div ref="area" class="wz-area">

        <WzStep v-model:filter="spellFilter" :id="step.id" :open="all.flatMap(s => s.open)" />
        </div>
        <aside v-if="stats" class="wz-side" aria-label="The character so far"><WzStats /></aside>
        </div>

      </section>
    </div>
  </div>
</template>
