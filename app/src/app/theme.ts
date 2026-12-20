// Colour themes. A theme is seven base colours (the last two, paper and cover, are the campaign journal's); every other colour token is derived from them,
// so changing one colour (say the accent) keeps the whole page consistent.
// The chosen theme is stored in the database (meta.theme) and applied as CSS variables on <html>.
import { ref, watchEffect } from 'vue'
import { state, touch } from '../data/store'
import { sysScale } from './shell'

export interface ThemeColors { bg: string; panel: string; ink: string; accent: string; link: string; paper: string; cover: string }
export interface ThemeSettings {
  /** A preset id, or 'system' (Parchment by day, Candlelight by night, following the OS). */
  preset: string
  /** Colours the user changed on top of the preset. */
  colors?: Partial<ThemeColors>
  /** Heading font id. */
  font?: string
  /** Text font id: body text, menus, tabs and tables. */
  textFont?: string
  /** Decorative style: frames, heading rules, fields and HP bars (drawn in the theme's colours); plain when unset. */
  flourish?: string
  /** The campaign journal as a book (unset) or plain: one stop at a time, its text always open to write, no paper or page turn. */
  journal?: 'plain'
  /** The saved theme picked (its colours are in `colors`, on top of its `preset`, so the world looks right anywhere). */
  saved?: string
}
/** A preset's whole look: the decorative style and the fonts it was made with ("Apply the whole look" in the dialog). */
export interface Look { flourish: string; font: string; textFont: string }
export interface Preset { id: string; name: string; note: string; dark: boolean; colors: ThemeColors; look: Look }

export const PRESETS: Preset[] = [
  { id: 'parchment', name: 'Parchment', note: 'Ink on old paper', dark: false,
    colors: { bg: '#f4ecdc', panel: '#fffaf0', ink: '#2a2420', accent: '#8c2f1f', link: '#7a2a1b', paper: '#f3e6c8', cover: '#6b4426' }, look: { flourish: 'illuminated', font: 'eb-garamond', textFont: 'alegreya' } },
  { id: 'candlelight', name: 'Candlelight', note: 'A tavern after dark', dark: true,
    colors: { bg: '#171412', panel: '#211c18', ink: '#ece4d8', accent: '#e0835f', link: '#f0a27f', paper: '#2c241d', cover: '#5a1a16' }, look: { flourish: 'wax', font: 'im-fell', textFont: 'lora' } },
  { id: 'dungeon', name: 'Dungeon', note: 'Cold stone and torchlight', dark: true,
    colors: { bg: '#141619', panel: '#1d2025', ink: '#dfe2e6', accent: '#e8a33d', link: '#f2c26b', paper: '#262a30', cover: '#2f3134' }, look: { flourish: 'runecarved', font: 'cinzel', textFont: 'system' } },
  { id: 'grove', name: 'Elven Grove', note: 'Moss, birch and gold leaf', dark: false,
    colors: { bg: '#eef0e2', panel: '#fbfcf4', ink: '#1f2a1e', accent: '#2f6b3a', link: '#36703f', paper: '#f2f0d9', cover: '#3f5a2e' }, look: { flourish: 'illuminated', font: 'cormorant', textFont: 'alegreya' } },
  { id: 'arcane', name: 'Arcane Tome', note: 'Starlight on violet vellum', dark: true,
    colors: { bg: '#15121e', panel: '#1e1a2b', ink: '#e6e0f2', accent: '#a78bfa', link: '#c4b5fd', paper: '#28223a', cover: '#3a2160' }, look: { flourish: 'illuminated', font: 'cinzel', textFont: 'crimson-pro' } },
  { id: 'infernal', name: 'Infernal', note: 'Brimstone and blood', dark: true,
    colors: { bg: '#1a0909', panel: '#271010', ink: '#f3e2d8', accent: '#d6a24a', link: '#f0b45c', paper: '#2e1412', cover: '#3a0d0b' }, look: { flourish: 'runecarved', font: 'im-fell', textFont: 'crimson-pro' } },
  { id: 'frost', name: 'Frostmaw', note: 'Glacier light and steel', dark: false,
    colors: { bg: '#e8eef3', panel: '#f8fbfd', ink: '#1b2733', accent: '#2a6496', link: '#245b8a', paper: '#eef3f6', cover: '#5a6e80' }, look: { flourish: 'plain', font: 'cinzel', textFont: 'atkinson' } },
  { id: 'feywild', name: 'Feywild', note: 'Dusk, petals and mischief', dark: false,
    colors: { bg: '#f5ecf2', panel: '#fffafd', ink: '#2b1f2b', accent: '#a23b7a', link: '#8e2f6a', paper: '#f8ecf2', cover: '#9e5274' }, look: { flourish: 'wax', font: 'cormorant', textFont: 'lora' } },
]

const SERIF = '"Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif'
/** Heading fonts: the system's first, then the ones shipped with the app (fonts/, SIL Open Font License). */
export const FONTS = [
  { id: 'book', name: 'Book', css: '"Iowan Old Style", "Palatino Linotype", Palatino, "Book Antiqua", Georgia, serif' },
  { id: 'classic', name: 'Classic', css: 'Constantia, Cambria, Georgia, serif' },
  { id: 'scribe', name: 'Scribe', css: 'Gabriola, "Palatino Linotype", Palatino, serif' },
  { id: 'chronicle', name: 'Chronicle', css: '"Book Antiqua", "Palatino Linotype", Garamond, serif' },
  { id: 'cinzel', name: 'Cinzel', css: `"Cinzel", ${SERIF}` },
  { id: 'eb-garamond', name: 'EB Garamond', css: `"EB Garamond", ${SERIF}` },
  { id: 'cormorant', name: 'Cormorant', css: `"Cormorant Garamond", ${SERIF}` },
  { id: 'im-fell', name: 'IM Fell', css: `"IM Fell English", ${SERIF}` },
  // `hard`: letters that are hard to read in a name (Uncial's d, g and t): names are set in a readable serif with the first
  // letter in the font, like an illuminated initial; section heads keep the font
  { id: 'uncial', name: 'Uncial', css: `"Uncial Antiqua", ${SERIF}`, hard: true },
  { id: 'medievalsharp', name: 'MedievalSharp', css: `"MedievalSharp", ${SERIF}`, hard: true },
  { id: 'almendra', name: 'Almendra', css: `"Almendra", ${SERIF}`, hard: true },
]
const SANS = '"Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif'
/** Text fonts: the system's own, then shipped ones made for reading. */
export const TEXT_FONTS = [
  // `scale`: a correction for a small x-height (measured at 100 px: Segoe, Atkinson and Lora 50, Alegreya 46, Crimson
  // Pro 42), so every text font reads about as large at the same size (the --fs-k of styles/app/base.css)
  { id: 'system', name: 'System', css: SANS, scale: 1 },
  { id: 'atkinson', name: 'Atkinson Hyperlegible', css: `"Atkinson Hyperlegible", ${SANS}`, scale: 1 },
  { id: 'alegreya', name: 'Alegreya', css: `"Alegreya", ${SERIF}`, scale: 1.08 },
  { id: 'crimson-pro', name: 'Crimson Pro', css: `"Crimson Pro", ${SERIF}`, scale: 1.15 },
  { id: 'lora', name: 'Lora', css: `"Lora", ${SERIF}`, scale: 1 },
]

/** Decorative styles: how frames, heading rules, fields and HP bars are drawn. */
export const FLOURISHES = [
  { id: 'plain', name: 'Plain', note: 'Clean lines' },
  { id: 'illuminated', name: 'Illuminated', note: 'Gilded rules and scrolled corners' },
  { id: 'runecarved', name: 'Runecarved', note: 'Cut in stone: chamfers, notches and gems' },
  { id: 'wax', name: 'Wax & Ribbon', note: 'Soft paper, ribbons and wax seals' },
]

export const COLOR_LABELS: Record<keyof ThemeColors, string> = {
  bg: 'Background', panel: 'Cards and menus', ink: 'Text', accent: 'Accent', link: 'Links', paper: 'Journal paper', cover: 'Book cover',
}

const darkQuery = window.matchMedia('(prefers-color-scheme: dark)')
const systemDark = ref(darkQuery.matches)

export const settings = (): ThemeSettings => state.db?.meta.theme ?? { preset: 'system' }

/** The preset that is in effect right now (resolving 'system'). */
export function activePreset(s = settings()): Preset {
  const id = s.preset === 'system' ? (systemDark.value ? 'candlelight' : 'parchment') : s.preset
  return PRESETS.find(p => p.id === id) ?? PRESETS[0]
}
export function effectiveColors(s = settings()): ThemeColors {
  const c = { ...activePreset(s).colors, ...s.colors }
  // a changed accent carries to the links, unless the links were changed too (a theme's own link colour goes with its own
  // accent: green headings with salmon links didn't)
  if (s.colors?.accent && !s.colors.link) c.link = linkFor(c)
  return c
}

// ---------- colour maths ----------
const hex = (c: string) => {
  const h = c.replace('#', '')
  const f = h.length === 3 ? h.split('').map(x => x + x).join('') : h
  return [0, 2, 4].map(i => parseInt(f.slice(i, i + 2), 16))
}
const toHex = (rgb: number[]) => '#' + rgb.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')
/** a moved t of the way towards b. */
const mix = (a: string, b: string, t: number) => { const x = hex(a), y = hex(b); return toHex(x.map((v, i) => v + (y[i] - v) * t)) }
const luminance = (c: string) => {
  const [r, g, b] = hex(c).map(v => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
export const isDark = (c: string) => luminance(c) < 0.2
/** The WCAG contrast ratio of two colours (1 to 21). */
export const contrast = (a: string, b: string) => { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }
/** A colour moved towards `toward` just far enough to read at `min`:1 on each background (WCAG AA: 4.5). */
function readable(c: string, on: string[], toward: string, min = 4.5): string {
  for (let t = 0; t <= 1.0001; t += 0.05) { const x = mix(c, toward, t); if (on.every(b => contrast(x, b) >= min)) return x }
  return toward
}

/** The link colour that goes with an accent: a little lighter on dark backgrounds, a little deeper on light ones. */
export const linkFor = (c: ThemeColors) => (isDark(c.bg) ? mix(c.accent, '#ffffff', 0.25) : mix(c.accent, c.ink, 0.12))

/** What a colour is checked against in the theme dialog: the ratio now, the least it should have, and the nearest colour
 * that has it (for "Make readable"). Text (ink) should have about 7:1, accents and links 4.5:1 (WCAG AA); the journal's
 * paper is read with the ink on it. */
export function colorCheck(c: ThemeColors, k: keyof ThemeColors): { ratio: number; min: number; fix?: string } | null {
  const worst = (x: string, on: string[]) => Math.min(...on.map(b => contrast(x, b)))
  const check = (ratio: number, min: number, fix: () => string) => ({ ratio, min, fix: ratio < min ? fix() : undefined })
  // a background moves away from the text on it (darker if it's the darker one); the text away from the cards
  const from = (x: string) => (luminance(x) < luminance(c.ink) ? '#000000' : '#ffffff')
  const away = isDark(c.panel) ? '#ffffff' : '#000000'
  switch (k) {
    case 'ink': return check(worst(c.ink, [c.bg, c.panel]), 7, () => readable(c.ink, [c.bg, c.panel], away, 7))
    case 'bg': return check(contrast(c.ink, c.bg), 7, () => readable(c.bg, [c.ink], from(c.bg), 7))
    case 'panel': return check(contrast(c.ink, c.panel), 7, () => readable(c.panel, [c.ink], from(c.panel), 7))
    case 'accent': return check(worst(c.accent, [c.bg, c.panel]), 4.5, () => readable(c.accent, [c.bg, c.panel], c.ink))
    case 'link': return check(worst(c.link, [c.bg, c.panel]), 4.5, () => readable(c.link, [c.bg, c.panel], c.ink))
    case 'paper': return check(contrast(c.ink, c.paper), 7, () => readable(c.paper, [c.ink], from(c.paper), 7))
    default: return null
  }
}

/** The colours made to go with the background: the cards and the journal's paper (the links already follow the accent). */
export function harmonised(c: ThemeColors): Partial<ThemeColors> {
  const dark = isDark(c.bg)
  return {
    panel: dark ? mix(c.bg, '#ffffff', 0.05) : mix(c.bg, '#ffffff', 0.62),
    paper: dark ? mix(c.bg, '#ffffff', 0.09) : mix(c.bg, '#f3e6c8', 0.5),
  }
}

/** All CSS variables for a set of base colours. Whatever is read as text stays readable, whatever was picked: the ink
 * at 4.5:1 at least (the dialog asks for 7), the accent and the links as text at 4.5:1 (the accent itself still fills
 * buttons and bars as picked). */
export function tokens(picked: ThemeColors): Record<string, string> {
  const dark = isDark(picked.bg)
  // the ink reads on the background and the cards; where one colour can't do both (a dark background under light
  // cards), on the cards, where most text is (the dialog shows the background's contrast)
  const away = isDark(picked.panel) ? '#ffffff' : '#000000'
  const both = readable(picked.ink, [picked.bg, picked.panel], away)
  const c = { ...picked, ink: contrast(both, picked.panel) >= 4.5 ? both : readable(picked.ink, [picked.panel], away) }
  // text on the accent: black or white, whichever reads better (white on a light gold accent didn't)
  const onAccent = contrast(c.accent, '#1a1410') >= contrast(c.accent, '#ffffff') ? '#1a1410' : '#ffffff'
  const panel2 = mix(c.panel, c.ink, dark ? 0.05 : 0.06)
  const grounds = [c.bg, c.panel, panel2]
  const asText = (x: string) => readable(x, grounds, c.ink)
  // grey text and the status colours read at 4.5:1 on every background, in every theme (a saved one too)
  const muted = readable(mix(c.ink, c.bg, dark ? 0.45 : 0.35), grounds, c.ink)
  const status = (base: string) => readable(base, grounds, c.ink)
  const bad = status(dark ? '#ef6a5a' : '#b3261e')
  return {
    '--bg': c.bg,
    '--panel': c.panel,
    '--panel-2': panel2,
    '--ink': c.ink,
    '--ink-2': mix(c.ink, c.bg, 0.25),
    '--muted': muted,
    '--line': mix(c.bg, c.ink, dark ? 0.16 : 0.13),
    // the edge of something to click or type in (inputs, selects, secondary buttons, switches): 3:1 on the panels
    '--line-strong': readable(mix(c.bg, c.ink, dark ? 0.3 : 0.28), [c.panel, panel2], c.ink, 3),
    // the keyboard focus ring: the accent, or the ink where the accent is too faint on the panel
    '--focus': contrast(c.accent, c.panel) >= 3 ? c.accent : readable(c.accent, [c.panel], c.ink, 3),
    '--accent': c.accent,
    // the accent as a mark that carries a state (a ticked box, a filled charge, the open tab's mark in the decorative
    // styles): 3:1 on the backgrounds, pushed toward the ink where a picked accent is too faint (the presets' own as is)
    '--accent-mark': readable(c.accent, grounds, c.ink, 3),
    // the accent where it's read: headings, labels, the current tab (pushed toward the ink when the accent is too faint)
    '--accent-text': asText(c.accent),
    // the lighter accent of hovers and second-level marks; as text it reads at 4.5:1 too
    '--accent-2': asText(dark ? mix(c.accent, '#ffffff', 0.2) : mix(c.accent, c.bg, 0.22)),
    '--on-accent': onAccent,
    // what goes well, wrong, is news or asks for care: death saves, errors, temporary HP, warnings
    '--good': status(dark ? '#5fbf6f' : '#2f7d3f'),
    '--bad': bad,
    // text on a danger button (AskDialog.vue): black or white, whichever reads better on --bad
    '--on-bad': contrast(bad, '#1a1410') >= contrast(bad, '#ffffff') ? '#1a1410' : '#ffffff',
    '--info': status(dark ? '#7aa7e6' : '#2f62b3'),
    '--caution': status(dark ? '#e0a83a' : '#8a5a00'),
    '--link': asText(c.link),
    // the campaign journal's pages (style.css .book)
    '--paper': c.paper,
    '--book-cover': c.cover,
    '--chip': mix(mix(c.panel, c.ink, dark ? 0.08 : 0.05), c.accent, 0.06),
    // GM-only text: a violet of its own, so it doesn't read as one more accent-coloured box
    '--secret-bg': mix(c.panel, dark ? '#a585e0' : '#6b3fa0', dark ? 0.13 : 0.07),
    '--secret-line': mix(c.panel, dark ? '#a585e0' : '#6b3fa0', 0.55),
    '--secret-ink': asText(dark ? '#b9a0ea' : '#5e3592'),
    '--warn': mix(c.panel, '#e0a020', dark ? 0.16 : 0.15),
    '--sb-bg': mix(c.panel, '#e0b060', dark ? 0.04 : 0.08),
    '--sb-line': c.accent,
    '--shadow': dark ? '0 1px 2px rgb(0 0 0 / .35), 0 4px 16px rgb(0 0 0 / .3)' : '0 1px 2px rgb(60 40 20 / .07), 0 4px 16px rgb(60 40 20 / .07)',
    'color-scheme': dark ? 'dark' : 'light',
  }
}

export function applyTheme() {
  const s = settings()
  const root = document.documentElement
  for (const [k, v] of Object.entries(tokens(effectiveColors(s)))) root.style.setProperty(k, v)
  const font: { css: string; hard?: boolean } = FONTS.find(f => f.id === s.font) ?? FONTS[0]
  root.style.setProperty('--serif', font.css)
  // entries' names (styles/app/base.css .entry-name): a readable serif with an initial in a hard font, else the font
  root.style.setProperty('--name-font', font.hard ? `"EB Garamond", ${SERIF}` : font.css)
  if (font.hard) root.dataset.initial = ''; else delete root.dataset.initial
  const text = TEXT_FONTS.find(f => f.id === s.textFont) ?? TEXT_FONTS[0]
  root.style.setProperty('--sans', text.css)
  root.style.setProperty('--fs-k', String(text.scale * Math.min(1.4, Math.max(0.9, sysScale.value))))
  // the decorative style (styles/): class "fx" and data-fx="<style>" on <html>; Plain has neither. The style gallery
  // (#/styles) shows every style in boxes of its own, so the window stays plain while it's open.
  const gallery = location.hash.startsWith('#/styles')
  const fx = !gallery && FLOURISHES.some(f => f.id === s.flourish && f.id !== 'plain') ? s.flourish! : ''
  root.classList.toggle('fx', !!fx)
  if (fx) root.dataset.fx = fx; else delete root.dataset.fx
  // the theme in effect, by name: the campaign journal's cover and page edges are dressed per theme (style.css)
  root.dataset.preset = activePreset(s).id
  // light or dark, for what only dark themes do (pictures dimmed a little, styles/app/base.css)
  root.dataset.scheme = isDark(effectiveColors(s).bg) ? 'dark' : 'light'
  // The browser's own UI (address bar on phones) follows the background.
  let meta = document.querySelector('meta[name="theme-color"]') as HTMLMetaElement | null
  if (!meta) { meta = document.createElement('meta'); meta.name = 'theme-color'; document.head.append(meta) }
  meta.content = effectiveColors(s).bg
}

/** Keep the page in sync with the stored theme (and with the OS for the 'system' preset). */
export function startTheme() {
  watchEffect(() => { void JSON.stringify(state.db?.meta.theme); void systemDark.value; applyTheme() })
  darkQuery.addEventListener('change', e => { systemDark.value = e.matches })
}

// ---------- themes the user saved: their own colours, kept on this computer for every world ----------

/** A theme made from changed colours: its name, the theme it was made from, and all seven colours (one saved before the
 * journal's paper and cover colours has fewer: it takes those of the theme it was made from). */
export interface SavedTheme { id: string; name: string; base: string; colors: ThemeColors }
const SAVED_KEY = 'gm-notes:saved-themes'
function readSaved(): SavedTheme[] {
  try {
    const v = JSON.parse(localStorage.getItem(SAVED_KEY) ?? '[]')
    // a theme saved before a colour existed (the journal's paper and cover) takes that colour from the theme it was made from
    return Array.isArray(v) ? v.filter(t => t?.id && t.name && t.colors?.bg)
      .map(t => ({ ...t, colors: { ...(PRESETS.find(p => p.id === t.base) ?? PRESETS[0]).colors, ...t.colors } })) : []
  } catch { return [] }
}
/** The saved themes (GM Notes' own storage on this computer: every world here has them, players and other devices don't). */
export const savedThemes = ref<SavedTheme[]>(readSaved())
function writeSaved() { try { localStorage.setItem(SAVED_KEY, JSON.stringify(savedThemes.value)) } catch { /* not saved; they're there until the app closes */ } }
const baseColors = (id: string) => (PRESETS.find(p => p.id === id) ?? PRESETS[0]).colors
/** The colours that differ from a theme's own (what's kept in the world as its changes). */
function changesFrom(base: string, c: ThemeColors): Partial<ThemeColors> | undefined {
  const b = baseColors(base), out: Partial<ThemeColors> = {}
  for (const k of Object.keys(c) as (keyof ThemeColors)[]) if (c[k] && c[k].toLowerCase() !== b[k]?.toLowerCase()) out[k] = c[k]
  // a link like the theme's own, under a new accent, follows the accent (as it does while picking colours)
  return Object.keys(out).length ? out : undefined
}
/** Save the colours as they are now as a theme called `name`, and use it. */
export function saveTheme(name: string): SavedTheme {
  const s = settings()
  const t: SavedTheme = { id: crypto.randomUUID(), name: name.trim().slice(0, 40) || 'My theme', base: activePreset(s).id, colors: { ...effectiveColors(s) } }
  savedThemes.value = [...savedThemes.value, t]
  writeSaved()
  setTheme({ saved: t.id })
  return t
}
/** Use a saved theme: its colours, on top of the theme it was made from. */
export function useSaved(t: SavedTheme) { setTheme({ preset: t.base, colors: changesFrom(t.base, t.colors), saved: t.id }) }
/** The saved theme takes the colours as they are now. */
export function updateSaved(id: string) {
  savedThemes.value = savedThemes.value.map(t => (t.id === id ? { ...t, colors: { ...effectiveColors(settings()) } } : t))
  writeSaved()
}
export function renameSaved(id: string, name: string) {
  savedThemes.value = savedThemes.value.map(t => (t.id === id ? { ...t, name: name.trim().slice(0, 40) || t.name } : t))
  writeSaved()
}
/** Delete a saved theme; a world using it keeps its colours. */
export function deleteSaved(id: string) {
  savedThemes.value = savedThemes.value.filter(t => t.id !== id)
  writeSaved()
  if (settings().saved === id) setTheme({ saved: undefined })
}
/** The picked saved theme, and whether the colours have been changed since it was saved. */
export function savedState(s = settings()): { theme?: SavedTheme; changed: boolean } {
  const theme = s.saved ? savedThemes.value.find(t => t.id === s.saved) : undefined
  if (!theme) return { changed: false }
  const now = effectiveColors(s)
  // links that follow the accent (none set by hand) aren't a change: the theme was saved before links followed it
  const keys = (Object.keys(now) as (keyof ThemeColors)[]).filter(k => k !== 'link' || s.colors?.link)
  return { theme, changed: keys.some(k => now[k].toLowerCase() !== theme.colors[k]?.toLowerCase()) }
}

export function setTheme(patch: Partial<ThemeSettings>) {
  const m = state.db!.meta
  m.theme = { ...settings(), ...patch }
  touch()
}
/** The preset's own style and fonts, on top of its colours. */
export function applyLook(p: Preset) { setTheme({ flourish: p.look.flourish === 'plain' ? undefined : p.look.flourish, font: p.look.font, textFont: p.look.textFont }) }
/** Whether the style and fonts are the preset's own already. */
export const hasLook = (p: Preset, s = settings()) => (s.flourish ?? 'plain') === p.look.flourish && (s.font ?? 'book') === p.look.font && (s.textFont ?? 'system') === p.look.textFont
export function setColor(key: keyof ThemeColors, value: string) {
  setTheme({ colors: { ...settings().colors, [key]: value } })
}
