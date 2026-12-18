<script setup lang="ts">
// "On this page": the headings of a long text, each a click away (a dungeon's rooms, a city's districts).
// Read from the rendered page, so hidden empty sections and GM-only parts in player mode aren't listed. On a wide
// window it stays in view while the page scrolls (styles: the end of the side column), marks the section being read,
// and has a way back to the top.
import { nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import type { Entry } from '../../model/types'
import { playerMode } from '../../data/store'
import { unfoldTo } from './headingFold'

const props = defineProps<{ e: Entry }>()
const heads = ref<{ text: string; level: number; el: HTMLElement }[]>([])
async function collect() {
  await nextTick()
  const els = [...document.querySelectorAll<HTMLElement>('.entry-main .md h1, .entry-main .md h2, .entry-main .md h3')]
  const all = els.map(el => ({ text: el.textContent?.trim() ?? '', level: Number(el.tagName[1]), el })).filter(h => h.text)
  // a heading every room repeats ("exits") says nothing about where it leads: left out
  const count = new Map<string, number>()
  for (const h of all) count.set(h.text.toLowerCase(), (count.get(h.text.toLowerCase()) ?? 0) + 1)
  heads.value = all.filter(h => (count.get(h.text.toLowerCase()) ?? 0) < 3)
}
onMounted(collect)
watch(() => [props.e.id, props.e.body, playerMode.value], collect)
const top = (h: { level: number }) => Math.min(...heads.value.map(x => x.level)) === h.level
/** A heading inside a folded section is unfolded first (headingFold.ts). */
const go = (el: HTMLElement) => { unfoldTo(el); el.scrollIntoView({ block: 'start', behavior: 'smooth' }) }
const toTop = () => window.scrollTo({ top: 0, behavior: 'smooth' })
/** The section being read: the last heading above the upper part of the window. */
const at = ref(-1)
const scrolled = ref(false)
function onScroll() {
  scrolled.value = window.scrollY > 600
  const line = window.innerHeight * 0.25
  let k = -1
  // a heading folded away (headingFold.ts) has no box and would always count as above
  heads.value.forEach((h, i) => { if (h.el.getClientRects().length && h.el.getBoundingClientRect().top < line) k = i })
  at.value = k
}
onMounted(() => { window.addEventListener('scroll', onScroll, { passive: true }); onScroll() })
onUnmounted(() => window.removeEventListener('scroll', onScroll))
</script>

<template>
  <div v-if="heads.length >= 5" class="card outline-card">
    <h3>On this page <button v-if="scrolled" type="button" class="link-btn outline-top" title="Back to the top of the page" @click="toTop">↑ Top</button></h3>
    <ul class="outline-list">
      <li v-for="(h, i) in heads" :key="i" :class="{ sub: !top(h), at: i === at }"><button type="button" class="link-btn" :aria-current="i === at ? 'location' : undefined" @click="go(h.el)">{{ h.text }}</button></li>
    </ul>
  </div>
</template>
