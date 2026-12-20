<script setup lang="ts">
// The theme in a dialog, opened from the ⚙ menu: on the left the big choices (the theme and the decorative style), on
// the right the fine-tuning (each colour and the heading and text fonts). Every change shows on the page at once; the
// backdrop is light so the page behind can be judged.
import { ask } from '../../app/ask'
import { computed, nextTick, ref } from 'vue'
import ModalFrame from '../ui/ModalFrame.vue'
import { COLOR_LABELS, FLOURISHES, FONTS, PRESETS, TEXT_FONTS, activePreset, applyLook, colorCheck, deleteSaved, effectiveColors, harmonised, hasLook, renameSaved, saveTheme, savedState, savedThemes, setColor, setTheme, settings, updateSaved, useSaved, type SavedTheme, type ThemeColors } from '../../app/theme'

const emit = defineEmits<{ close: [] }>()
const s = computed(settings)
/** How a campaign's journal shows (JournalBook, JournalPlain). */
const JOURNALS = [
  { id: 'book', name: 'Book', note: 'Pages on paper that turn over' },
  { id: 'plain', name: 'Plain', note: 'One session at a time, its notes open to write' },
] as const
const colors = computed(() => effectiveColors(s.value))
const changed = computed(() => Object.keys(s.value.colors ?? {}) as (keyof ThemeColors)[])
const keys = Object.keys(COLOR_LABELS) as (keyof ThemeColors)[]
const parchment = PRESETS.find(p => p.id === 'parchment')!
const candle = PRESETS.find(p => p.id === 'candlelight')!

function pick(id: string) {
  // A new theme starts clean; keeping old colour changes on top of it rarely looks right.
  setTheme({ preset: id, colors: undefined, saved: undefined })
}
// ---- saved themes: the colours as they are, under a name; kept on this computer for every world ----
const mine = computed(() => savedState(s.value))
/** Naming a new saved theme (the name field is open), or renaming one (its id). */
const naming = ref(false)
const renaming = ref('')
const name = ref('')
const nameInput = ref<HTMLInputElement | null>(null)
/** The rename field (inside the list of themes, so a list of one). */
const renameInput = ref<HTMLInputElement[]>([])
async function startNaming() { naming.value = true; renaming.value = ''; name.value = ''; await nextTick(); nameInput.value?.focus() }
async function startRename(t: SavedTheme) { renaming.value = t.id; naming.value = false; name.value = t.name; await nextTick(); renameInput.value[0]?.select() }
function finishName() {
  if (renaming.value) renameSaved(renaming.value, name.value)
  else if (naming.value && name.value.trim()) saveTheme(name.value)
  naming.value = false; renaming.value = ''
}
async function remove(t: SavedTheme) { if (await ask({ title: `Delete the theme “${t.name}”?`, text: 'Worlds using it keep its colours.', yes: 'Delete theme', danger: true })) deleteSaved(t.id) }
function resetColor(k: keyof ThemeColors) {
  const c = { ...s.value.colors }
  delete c[k]
  setTheme({ colors: Object.keys(c).length ? c : undefined })
}
const preview = (p: { colors: ThemeColors }) => ({ '--p-bg': p.colors.bg, '--p-panel': p.colors.panel, '--p-ink': p.colors.ink, '--p-accent': p.colors.accent })

// ---- readable colours: each colour's contrast, and the nearest readable one ----
const checks = computed(() => Object.fromEntries(keys.map(k => [k, colorCheck(colors.value, k)])))
const ratio = (r: number) => `${r < 10 ? r.toFixed(1) : Math.round(r)}:1`
const checkTip = (k: keyof ThemeColors) => {
  const c = checks.value[k]
  if (!c) return ''
  const what = k === 'accent' || k === 'link' ? 'on the background and cards' : k === 'ink' ? 'on the background and cards' : 'with the text on it'
  return `${ratio(c.ratio)} ${what}; ${c.min}:1 reads well.${k === 'accent' && c.fix ? ' Headings and labels in the accent are made darker or lighter until they read; buttons keep it as picked.' : ''}`
}
// ---- the whole look of the preset (its style and fonts) ----
const preset = computed(() => activePreset(s.value))
const lookShown = computed(() => s.value.preset !== 'system' && !hasLook(preset.value, s.value))
const lookWords = computed(() => {
  const l = preset.value.look
  return [FLOURISHES.find(f => f.id === l.flourish)?.name, FONTS.find(f => f.id === l.font)?.name, TEXT_FONTS.find(f => f.id === l.textFont)?.name].join(' · ')
})
// ---- harmonise: the cards and the journal's paper made from the background; undone with the colours before ----
const beforeHarmony = ref<Partial<ThemeColors> | undefined | null>(null)
const harmonyNeeded = computed(() => {
  const h = harmonised(colors.value)
  return (Object.keys(h) as (keyof ThemeColors)[]).some(k => h[k]!.toLowerCase() !== colors.value[k].toLowerCase())
})
function harmonise() {
  beforeHarmony.value = s.value.colors ? { ...s.value.colors } : undefined
  setTheme({ colors: { ...s.value.colors, ...harmonised(colors.value) } })
}
function undoHarmony() { setTheme({ colors: beforeHarmony.value ?? undefined }); beforeHarmony.value = null }

/** Esc while a name is being typed cancels the name, not the dialog. */
const escape = () => { if (!naming.value && !renaming.value) return false; naming.value = false; renaming.value = ''; return true }
</script>

<template>
  <ModalFrame teleport back-class="theme-dialog-back" class="theme-dialog" aria-label="Theme and colours" title="Theme & colours" :escape="escape" @close="emit('close')">
    <div class="theme-cols">
      <section>
        <h4>Theme</h4>
        <div class="preset-grid">
          <button class="preset" :class="{ on: s.preset === 'system' && !mine.theme }" :aria-pressed="s.preset === 'system' && !mine.theme" @click="pick('system')">
            <span class="preset-prev split" :style="{ '--p-a': parchment.colors.bg, '--p-b': candle.colors.bg, '--p-accent': parchment.colors.accent }"><i /></span>
            <span class="preset-name">Day &amp; night</span>
            <span class="preset-note">Parchment or Candlelight, like your system</span>
            <Ico v-if="s.preset === 'system' && !mine.theme" n="done" class="preset-tick" />
          </button>
          <button v-for="p in PRESETS" :key="p.id" class="preset own" :class="{ on: s.preset === p.id && !mine.theme }" :aria-pressed="s.preset === p.id && !mine.theme" :style="preview(p)" @click="pick(p.id)">
            <span class="preset-prev"><b /><i /></span>
            <span class="preset-name">{{ p.name }}</span>
            <span class="preset-note">{{ p.note }}</span>
            <Ico v-if="s.preset === p.id && !mine.theme" n="done" class="preset-tick" />
          </button>
        </div>
        <p v-if="lookShown" class="look-offer small">
          <span>{{ preset.name }} was made with <b>{{ lookWords }}</b>.</span>
          <button type="button" class="chip-btn" @click="applyLook(preset)">Apply the whole look</button>
        </p>
        <template v-if="savedThemes.length">
          <h4>Your themes <span class="muted small">on this computer, for every world</span></h4>
          <div class="preset-grid">
            <div v-for="t in savedThemes" :key="t.id" class="preset saved-theme" :class="{ on: mine.theme?.id === t.id }" role="button" tabindex="0" :title="`Use ${t.name}`" @click="useSaved(t)" @keydown.enter="useSaved(t)">
              <span class="preset-prev" :style="preview(t)"><b /><i /></span>
              <input v-if="renaming === t.id" ref="renameInput" v-model="name" class="saved-name-input" maxlength="40" aria-label="The theme's name" @click.stop @keydown.enter.stop="finishName" @blur="finishName" />
              <span v-else class="preset-name">{{ t.name }}</span>
              <span class="preset-note">{{ mine.theme?.id === t.id && mine.changed ? 'changed since saved' : `from ${PRESETS.find(p => p.id === t.base)?.name ?? 'a theme'}` }}</span>
              <Ico v-if="mine.theme?.id === t.id" n="done" class="preset-tick" />
              <span class="saved-actions">
                <button type="button" class="link-btn" title="Rename" @click.stop="startRename(t)"><Ico n="edit" /></button>
                <button type="button" class="link-btn" title="Delete" @click.stop="remove(t)"><Ico n="close" /></button>
              </span>
            </div>
          </div>
        </template>
        <h4>Style</h4>
        <div class="preset-grid">
          <button v-for="f in FLOURISHES" :key="f.id" class="preset style-pick" :class="{ on: (s.flourish ?? 'plain') === f.id }" :aria-pressed="(s.flourish ?? 'plain') === f.id" @click="setTheme({ flourish: f.id === 'plain' ? undefined : f.id })">
            <span class="preset-name">{{ f.name }}</span>
            <span class="preset-note">{{ f.note }}</span>
            <Ico v-if="(s.flourish ?? 'plain') === f.id" n="done" class="preset-tick" />
          </button>
        </div>
        <h4>Campaign journal</h4>
        <div class="preset-grid">
          <button v-for="j in JOURNALS" :key="j.id" class="preset style-pick" :class="{ on: (s.journal ?? 'book') === j.id }" :aria-pressed="(s.journal ?? 'book') === j.id" @click="setTheme({ journal: j.id === 'book' ? undefined : 'plain' })">
            <span class="preset-name">{{ j.name }}</span>
            <span class="preset-note">{{ j.note }}</span>
            <Ico v-if="(s.journal ?? 'book') === j.id" n="done" class="preset-tick" />
          </button>
        </div>
      </section>
      <section>
        <!-- a sample made of the app's own parts, drawn with the current theme, colours, fonts and style -->
        <div class="card theme-sample" aria-label="Preview">
          <div class="md"><h2>Celeste Nevoya</h2></div>
          <p class="small">Warlock 11 · played by <a href="#" @click.prevent>Rebecca</a></p>
          <input value="Damage / heal" aria-label="Sample field" tabindex="-1" readonly />
          <div class="cs-hp-bar"><i style="width: 62%" /></div>
          <div class="theme-sample-row">
            <span class="chip">Arcana</span><span class="badge">Known</span>
            <span class="pips-inline"><button type="button" class="pip on" tabindex="-1" /><button type="button" class="pip on" tabindex="-1" /><button type="button" class="pip" tabindex="-1" /></span>
            <label class="small"><input type="checkbox" checked tabindex="-1" /> Prepared</label>
            <button type="button" class="primary small-btn" tabindex="-1">Long rest</button>
          </div>
        </div>
        <h4>Colours <span class="saved-buttons">
          <button v-if="mine.theme && mine.changed" class="link-btn" :title="`Keep these colours in ${mine.theme.name}`" @click="updateSaved(mine.theme.id)">Update “{{ mine.theme.name }}”</button>
          <button v-if="changed.length || mine.theme" class="link-btn" title="Keep these colours as a theme of your own, for every world on this computer" @click="startNaming">Save as a theme…</button>
          <button v-if="beforeHarmony !== null" class="link-btn" title="The colours as they were before" @click="undoHarmony">Undo harmonise</button>
          <button v-else-if="changed.includes('bg') && harmonyNeeded" class="link-btn" title="Cards and the journal's paper made from your background" @click="harmonise">Harmonise</button>
          <button v-if="changed.length" class="link-btn" @click="setTheme({ colors: undefined, saved: undefined }); beforeHarmony = null">Reset all</button>
        </span></h4>
        <form v-if="naming" class="saved-new" @submit.prevent="finishName">
          <input ref="nameInput" v-model="name" maxlength="40" placeholder="Name, e.g. Ember" aria-label="The new theme's name" />
          <button type="submit" class="primary" :disabled="!name.trim()">Save</button>
          <button type="button" @click="naming = false">Cancel</button>
        </form>
        <div class="color-rows">
          <label v-for="k in keys" :key="k" class="color-row">
            <input type="color" :value="colors[k]" @input="setColor(k, ($event.target as HTMLInputElement).value)" />
            <span>{{ COLOR_LABELS[k] }}</span>
            <code>{{ colors[k] }}</code>
            <span v-if="checks[k]" class="contrast" :class="{ low: !!checks[k]!.fix }" :title="checkTip(k)">{{ ratio(checks[k]!.ratio) }}</span>
            <button v-if="checks[k]?.fix" type="button" class="link-btn" :title="`Use ${checks[k]!.fix}, the nearest colour that reads well`" @click.prevent="setColor(k, checks[k]!.fix!)">Make readable</button>
            <span v-else-if="k === 'link' && changed.includes('accent') && !changed.includes('link')" class="muted small">follows the accent</span>
            <button v-if="changed.includes(k)" class="link-btn" title="Back to the theme's colour" @click.prevent="resetColor(k)"><Ico n="undo" /></button>
          </label>
        </div>
        <h4>Heading font</h4>
        <div class="font-grid">
          <button v-for="f in FONTS" :key="f.id" class="font-pick" :class="{ on: (s.font ?? 'book') === f.id }" :aria-pressed="(s.font ?? 'book') === f.id" @click="setTheme({ font: f.id })"><span class="font-aa" :style="{ fontFamily: f.css }">Aa 11</span><span class="font-name">{{ f.name }}</span></button>
        </div>
        <h4>Text font</h4>
        <div class="font-grid">
          <button v-for="f in TEXT_FONTS" :key="f.id" class="font-pick" :class="{ on: (s.textFont ?? 'system') === f.id }" :aria-pressed="(s.textFont ?? 'system') === f.id" title="Body text, menus, tabs and tables" @click="setTheme({ textFont: f.id })"><span class="font-aa" :style="{ fontFamily: f.css }">Aa 11</span><span class="font-name">{{ f.name }}</span></button>
        </div>
      </section>
    </div>
    <p class="small muted">Saved with the world, so it looks the same on every computer. <a href="#/styles" @click="emit('close')">Compare styles</a> side by side.</p>
  </ModalFrame>
</template>
