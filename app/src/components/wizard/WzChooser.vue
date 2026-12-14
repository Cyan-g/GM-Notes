<script setup lang="ts">
// The character creator's way of choosing: a narrow list on the left (one line each, a short fact beside the name)
// and, beside it, the details of the one looked at, so what's being chosen reads without scrolling. Clicking a row
// looks at it and picks it (the step decides what picking means: one choice, several, toggling); the arrow keys move
// through the list just looking, Enter or Space picks. The list stays in place while the details scroll.
//   items   rows: id, label, hint (the short fact), group (a heading above the rows of the group), mark (✓ text)
//   picked  what's picked (one id or several): marked in the list
//   top     slot above the list (the level, a filter); `detail` slot: the item looked at
//   need    still to pick here: the list is marked (accent outline), with `needText` as its tag
// Nothing is looked at until a row is clicked (or picked before): the details side says how to choose instead.
// On a phone (`phone`) the list is the page, boxes four to a row (three with `wide`: choices with traits), each with its
// fact, `icon` (a class's) and `chips` (a species' traits); tapping one opens its details as a page with a big Take
// button (looking no longer takes it); taking goes back to the list, unless what was taken asks to choose something
// (a skill, a feat's spells): then the page stays with those on top, and its button goes to the next open one (Back
// still leaves them for later). The creator asks for the picked one's page when its open picks are
// wanted (openPicks.ts). In the creator the page's Back and Take go up into its row (#wz-row-tools, CharacterWizard);
// elsewhere (a dialog) Back is on top and Take at the bottom of the screen.
// `toggles`: the step leaves the picked one out when it's picked again (a subclass), so its page offers that.
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { phone } from '../../app/shell'
import { goToOpen, OPEN_PICKED } from './openPicks'

/** `off`: can't be taken now (its prerequisite): shown dimmed, the reason in `hint`. `icon`: an SVG body (512 box) and
 * `chips`: short facts as chips, both only in a phone's boxes. */
export interface ChooserItem { id: string; label: string; hint?: string; group?: string; mark?: string; title?: string; off?: boolean; icon?: string; chips?: string[] }
const props = defineProps<{ items: ChooserItem[]; picked?: string | string[] | null; label: string; empty?: string; need?: boolean; needText?: string; intro?: string; toggles?: boolean; wide?: boolean }>()
const emit = defineEmits<{ pick: [id: string] }>()

const isPicked = (id: string) => (Array.isArray(props.picked) ? props.picked.includes(id) : props.picked === id)
/** The one looked at: the last clicked or moved to; else the (first) picked one; else none. */
const looked = ref<string | undefined>(Array.isArray(props.picked) ? props.picked[0] : props.picked ?? undefined)
const shown = computed(() => props.items.find(x => x.id === looked.value) ?? props.items.find(x => isPicked(x.id)))
/** The row looked at is marked once something is looked at or picked: before that, nothing looks chosen. */
const marked = computed(() => !!looked.value || props.items.some(x => isPicked(x.id)))
// another single choice picked elsewhere (or reset): look at it
watch(() => props.picked, p => { if (typeof p === 'string' && p) looked.value = p })

const list = ref<HTMLElement | null>(null)
function click(x: ChooserItem) {
  looked.value = x.id
  if (phone.value) { page.value = true; window.scrollTo(0, 0) } else emit('pick', x.id)
}
// ---- on a phone: the row looked at as a page of its own ----
const page = ref(false)
/** In the creator: its row takes the page's Back and Take. */
const inRow = ref(false)
onMounted(() => { inRow.value = !!document.getElementById('wz-row-tools') })
/** The page, and how many picks on it are still open (as the step marks them). */
const pageEl = ref<HTMLElement | null>(null)
const openHere = ref(0)
const count = () => { openHere.value = pageEl.value?.querySelectorAll('.wz-todo').length ?? 0 }
const watcher = new MutationObserver(count)
watch(pageEl, el => { watcher.disconnect(); if (el) watcher.observe(el, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] }); count() }, { flush: 'post' })
// the creator wants the open picks: the picked one's page, the first open pick on it
function openPicked(ev: Event) {
  const d = (ev as CustomEvent<{ handled: boolean }>).detail
  const id = Array.isArray(props.picked) ? props.picked[0] : props.picked
  if (!phone.value || page.value || !id || d.handled) return
  d.handled = true
  looked.value = id
  page.value = true
  window.scrollTo(0, 0)
  void nextTick(() => goToOpen(pageEl.value))
}
onMounted(() => document.addEventListener(OPEN_PICKED, openPicked))
onBeforeUnmount(() => { document.removeEventListener(OPEN_PICKED, openPicked); watcher.disconnect() })
/** Back to the list, the row looked at in view. */
async function close() {
  page.value = false
  await nextTick()
  list.value?.querySelector<HTMLElement>(`[data-id="${CSS.escape(looked.value ?? '')}"]`)?.scrollIntoView({ block: 'center' })
}
/** Take the one looked at: back to the list, unless it asks to choose something (shown on top of its page). */
async function take() {
  if (shown.value && !isPicked(shown.value.id)) emit('pick', shown.value.id)
  await nextTick()
  if (pageEl.value?.querySelector('.wz-todo')) window.scrollTo(0, 0)
  else void close()
}
function untake() { if (shown.value && isPicked(shown.value.id)) emit('pick', shown.value.id); void close() }
async function move(by: number) {
  const i = props.items.findIndex(x => x.id === shown.value?.id)
  const next = props.items[i < 0 ? 0 : Math.max(0, Math.min(props.items.length - 1, i + by))]
  if (!next) return
  looked.value = next.id
  await nextTick()
  // keep the row in view by scrolling the list only (not the page)
  const l = list.value, row = l?.querySelector<HTMLElement>(`[data-id="${CSS.escape(next.id)}"]`)
  if (l && row) {
    const top = row.offsetTop, bottom = top + row.offsetHeight // the list is the rows' offset parent
    if (top < l.scrollTop) l.scrollTop = top - 4
    else if (bottom > l.scrollTop + l.clientHeight) l.scrollTop = bottom - l.clientHeight + 4
  }
}
function key(ev: KeyboardEvent) {
  if (ev.key === 'ArrowDown') { ev.preventDefault(); void move(1) }
  else if (ev.key === 'ArrowUp') { ev.preventDefault(); void move(-1) }
  else if ((ev.key === 'Enter' || ev.key === ' ') && shown.value) { ev.preventDefault(); emit('pick', shown.value.id) }
}
/** Rows with a group heading where a new group starts. */
const rows = computed(() => props.items.map((x, i) => ({ x, head: x.group && x.group !== props.items[i - 1]?.group ? x.group : '' })))
</script>

<template>
  <div v-if="phone && page && shown" ref="pageEl" class="wz-ch-page" :class="{ 'in-row': inRow }">
    <Teleport defer :to="inRow ? '#wz-row-tools' : 'body'" :disabled="!inRow">
      <button type="button" class="wz-ch-back" @click="close">‹ {{ label }}</button>
    </Teleport>
    <div class="wz-ch-detail"><slot name="detail" :item="shown" :picked="isPicked(shown.id)" /></div>
    <Teleport defer :to="inRow ? '#wz-row-tools' : 'body'" :disabled="!inRow">
      <div class="wz-take-bar">
        <button v-if="isPicked(shown.id) && openHere" type="button" class="primary" @click="goToOpen(pageEl)">To choose<span class="wz-take-more"> here</span> ↓</button>
        <template v-else-if="isPicked(shown.id)">
          <button type="button" class="primary" @click="close"><Ico n="done" /> Taken<span class="wz-take-more"> · back to the list</span></button>
          <button v-if="toggles" type="button" @click="untake">Leave it out</button>
        </template>
        <button v-else type="button" class="primary" @click="take">Take {{ shown.label }}</button>
      </div>
    </Teleport>
  </div>
  <div v-else class="wz-chooser">
    <div class="wz-ch-side">
      <slot name="top" />
      <div ref="list" class="wz-ch-list" :class="{ 'wz-todo': need, wide }" role="listbox" tabindex="0" :aria-label="label" :aria-activedescendant="shown ? `wzc-${shown.id}` : undefined" @keydown="key">
        <template v-for="{ x, head } in rows" :key="x.id">
          <div v-if="head" class="wz-ch-group">{{ head }}</div>
          <div :id="`wzc-${x.id}`" :data-id="x.id" class="wz-ch-row" role="option" :aria-selected="isPicked(x.id)" :title="x.title"
               :class="{ on: isPicked(x.id), shown: shown?.id === x.id && marked, off: x.off && !isPicked(x.id) }" @click="click(x)">
            <span class="wz-ch-tick" aria-hidden="true"><Ico v-if="isPicked(x.id)" n="done" /></span>
            <svg v-if="phone && x.icon" class="gi wz-ch-icon" viewBox="0 0 512 512" fill="currentColor" aria-hidden="true" v-html="x.icon" />
            <span class="wz-ch-label">{{ x.label }}<small v-if="x.mark" class="wz-ch-mark">{{ x.mark }}</small></span>
            <small v-if="x.hint" class="wz-ch-hint">{{ x.hint }}</small>
            <span v-if="phone && x.chips?.length" class="wz-ch-chips"><span v-for="c in x.chips" :key="c" class="wz-ch-chip">{{ c }}</span></span>
          </div>
        </template>
        <p v-if="!items.length" class="muted small wz-ch-empty">{{ empty ?? 'Nothing to choose from.' }}</p>
      </div>
    </div>
    <div class="wz-ch-detail">
      <slot v-if="shown" name="detail" :item="shown" :picked="isPicked(shown.id)" />
      <div v-else class="wz-ch-intro">
        <p>{{ intro ?? `Click one on the left to see it here: clicking takes it, and you can change it as often as you like.` }}</p>
        <p class="muted small">Or use the arrow keys in the list to look through them, and Enter to take one.</p>
      </div>
    </div>
  </div>
</template>
