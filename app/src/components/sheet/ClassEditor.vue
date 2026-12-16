<script setup lang="ts">
// The Edit page's classes on a character's sheet: each class with its level, subclass and (for a class without a
// standard one) hit die, added and removed here (multiclassing). Without a class, the plain level counts on its own.
// Split out of CharacterSheet.vue.
import Dropdown from '../ui/Dropdown.vue'
import { useReadOnly } from '../../composables/useReadOnly'
import { computed } from 'vue'
import type { ClassLine, Entry } from '../../model/types'
import { byType } from '../../data/store'
import { DICE, classesOf } from '../../model/classes'
import { builtInDie, classOptionsFor, dieOf } from '../../character/classRules'
import { changed } from '../../data/edit'
import { levelOf } from '../../character/sheet'
import { forPreset, term } from '../../rules/rules'

const props = defineProps<{ pc: Entry }>()
/** Shown only while building; nothing changes in a read-only world, nor on a character that's read-only here. */
const ro = useReadOnly()
const level = computed(() => levelOf(props.pc))
const num = (ev: Event) => { const v = (ev.target as HTMLInputElement).value.trim(); return v === '' ? undefined : Number(v) }

// ---- classes: each with its level, subclass and (for a class without a standard one) hit die ----
const classes = computed(() => classesOf(props.pc))
function setClasses(fn: (l: ClassLine[]) => void) {
  if (ro.value) return
  const l: ClassLine[] = JSON.parse(JSON.stringify(classes.value))
  fn(l)
  if (l.length) { props.pc.fields.classLevels = l; delete props.pc.fields.level } else delete props.pc.fields.classLevels
  changed(props.pc)
}
const classOptions = (cur: string) => classOptionsFor(props.pc).filter(o => o.id === cur || !classes.value.some(l => l.class === o.id))
const subclassesOf = (cls: string) => forPreset((byType.value.get('subclass') ?? []).filter(e => e.fields.class === cls), props.pc)
function addClass() {
  const free = classOptions('')[0]
  if (!free) return
  // The first class takes over a plain level the character had.
  setClasses(l => l.push({ class: free.id, level: l.length ? 1 : Math.min(20, Math.max(1, Number(props.pc.fields.level) || 1)) }))
}
const setClass = (i: number, cls: string) => setClasses(l => { l[i] = { class: cls, level: l[i].level } })
const setClassLevel = (i: number, v: number | undefined) => setClasses(l => { l[i].level = Math.min(20, Math.max(1, Math.round(v ?? 1))) })
const setSubclass = (i: number, id: string) => setClasses(l => { if (id) l[i].subclass = id; else delete l[i].subclass })
const setDie = (i: number, die: string) => setClasses(l => { if (die && die !== builtInDie(l[i].class)) l[i].die = die; else delete l[i].die })
const levelOver = computed(() => classes.value.reduce((n, l) => n + (Number(l.level) || 0), 0) > 20)
</script>

<template>
  <section class="cs-classes">
    <h4>Classes <span v-if="classes.length" class="muted small">level {{ level }}</span><button class="link-btn" :disabled="!classOptions('').length" @click="addClass"><Ico n="plus" /> Class</button></h4>
    <p v-if="!classes.length" class="muted small">No class yet: the level below counts on its own.</p>
    <div v-for="(l, i) in classes" :key="i" class="cs-class-row">
      <Dropdown :value="l.class" :aria-label="`Class ${i + 1}`" @change="setClass(i, ($event.target as HTMLSelectElement).value)">
        <option v-for="o in classOptions(l.class)" :key="o.id" :value="o.id">{{ o.label }}</option>
      </Dropdown>
      <label class="small">Level <input type="number" min="1" max="20" :value="l.level" @change="setClassLevel(i, num($event))" /></label>
      <Dropdown :value="l.subclass ?? ''" :aria-label="`Subclass of class ${i + 1}`" :disabled="!subclassesOf(l.class).length && !l.subclass" @change="setSubclass(i, ($event.target as HTMLSelectElement).value)">
        <option value="">{{ subclassesOf(l.class).length ? `${term('subclass', pc)}…` : `No ${term('subclass', pc, 'plural')}` }}</option>
        <option v-for="sc in subclassesOf(l.class)" :key="sc.id" :value="sc.id">{{ sc.name }}</option>
      </Dropdown>
      <Dropdown v-if="!builtInDie(l.class)" :value="dieOf(l)" title="This class's hit die" @change="setDie(i, ($event.target as HTMLSelectElement).value)">
        <option v-for="d in DICE" :key="d" :value="d">{{ d }}</option>
      </Dropdown>
      <span v-else class="muted small" title="The class's hit die">{{ dieOf(l) }}</span>
      <button class="link-btn x" title="Remove this class" @click="setClasses(x => x.splice(i, 1))"><Ico n="close" /></button>
    </div>
    <p v-if="levelOver" class="error small">The class levels add up to more than 20; the sheet counts 20.</p>
  </section>
</template>
