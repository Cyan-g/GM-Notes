<script setup lang="ts">
// Bring in an exported entry or world: shows what's new, what it updates and what's already the same, then imports.
import { errorText } from '../../app/errors'
import { dayText } from '../../app/dates'
import { stage, withProgress } from '../../app/progress'
import TypeIcon from '../ui/TypeIcon.vue'
import { computed, ref } from 'vue'
import { useDialog } from '../../composables/useDialog'
import { SCHEMA } from '../../model/schema'
import { applyImport, importChanges, type ImportItem, type ImportPlan } from '../../data/transfer'
import { go, hrefEntry } from '../../app/router'
import { backupNow, state } from '../../data/store'
import { desktop } from '../../storage/desktop'

const plan = defineModel<ImportPlan | null>({ required: true })
const busy = ref(false), error = ref('')
const when = (iso: string) => dayText(iso)
const main = computed(() => plan.value?.items.find(i => i.entry.id === plan.value?.main))
const of = (s: ImportItem['status']) => plan.value?.items.filter(i => i.status === s) ?? []
/** Per type: how many are new, changed and the same. */
const table = computed(() => SCHEMA.map(t => {
  const list = plan.value?.items.filter(i => i.entry.type === t.type) ?? []
  return { t, new: list.filter(i => i.status === 'new').length, changed: list.filter(i => i.status === 'changed').length, same: list.filter(i => i.status === 'same').length }
}).filter(r => r.new + r.changed + r.same))
const anything = computed(() => !!plan.value && importChanges(plan.value))
const allTaken = computed({
  get: () => of('changed').every(i => i.take),
  set: v => { for (const i of of('changed')) i.take = v },
})

async function run() {
  if (!plan.value) return
  busy.value = true; error.value = ''
  try {
    const copy = plan.value.copyName
    // a backup of its own first: an import can replace many entries at once (the bar is up for both)
    const id = anything.value ? await withProgress('Importing', async () => { await stage('Importing', 'A backup first'); await backupNow(); return applyImport(plan.value!) }) : main.value?.here?.id
    if (copy) await desktop?.worlds.copyDone(copy)
    plan.value = null
    go(id ? hrefEntry(id) : '#/')
  } catch (e) { error.value = errorText(e) }
  finally { busy.value = false }
}
const close = () => { plan.value = null }
// the dialog frame: focus in and back, Tab kept inside, Esc and a click beside it (composables/useDialog)
const dlg = ref<HTMLElement>()
const { requestClose } = useDialog(dlg, () => { close() })
</script>

<template>
  <div v-if="plan" class="qs-backdrop" @mousedown.self="requestClose">
    <form ref="dlg" class="qs transfer" @submit.prevent="run">
      <header class="modal-head">
        <h2 v-if="main">Import <TypeIcon :type="main.entry.type" /> {{ main.entry.name }}</h2>
        <h2 v-else-if="plan.presets">Import the rule preset{{ plan.bundle.presets!.length > 1 ? 's' : '' }} {{ plan.bundle.presets!.map(p => `“${p.name}”`).join(', ') }}</h2>
        <h2 v-else>Import the world “{{ plan.from }}”</h2>
        <span class="spacer" /><button type="button" class="x" title="Close (Esc)" @click="requestClose"><Ico n="close" /></button></header>
      <p v-if="plan.presets" class="muted small">From “{{ plan.from }}”<template v-if="when(plan.exported)">, exported {{ when(plan.exported) }}</template>.
        Matched by id only: entries this world already has stay as they are unless you tick them below; the rest are added.</p>
      <p v-else class="muted small">From “{{ plan.from }}”<template v-if="when(plan.exported)">, exported {{ when(plan.exported) }}</template>.
        Entries you already have (the same one, or the same type and name) are updated; the rest are added.</p>
      <p v-if="plan.presets" class="small">
        <template v-if="plan.presets.add.length">New rule preset{{ plan.presets.add.length > 1 ? 's' : '' }}: <b>{{ plan.presets.add.map(p => p.name).join(', ') }}</b>. </template>
        <template v-if="plan.presets.kept.length">Already here, left as {{ plan.presets.kept.length > 1 ? 'they are' : 'it is' }}: {{ plan.presets.kept.map(p => p.name).join(', ') }}.</template>
      </p>

      <table class="grid transfer-table">
        <thead><tr><th></th><th>New</th><th>Updated</th><th>Already the same</th></tr></thead>
        <tbody>
          <tr v-for="r in table" :key="r.t.type">
            <td><TypeIcon :type="r.t.type" /> {{ r.t.plural }}</td>
            <td>{{ r.new || '' }}</td><td>{{ r.changed || '' }}</td><td class="muted">{{ r.same || '' }}</td>
          </tr>
        </tbody>
      </table>

      <template v-if="of('changed').length">
        <h4>Updated <label class="check inline"><input v-model="allTaken" type="checkbox" /> all</label></h4>
        <p class="muted small">Untick one to keep yours as it is.</p>
        <ul class="transfer-items">
          <li v-for="i in of('changed')" :key="i.ready.id">
            <input v-model="i.take" type="checkbox" :aria-label="`Update ${i.here!.name}`" />
            <span class="name"><TypeIcon :type="i.entry.type" /> <a :href="hrefEntry(i.here!.id)" target="_blank">{{ i.here!.name }}</a></span>
            <span v-if="i.here!.name !== i.ready.name" class="muted small">becomes “{{ i.ready.name }}”</span>
          </li>
        </ul>
      </template>
      <details v-if="of('new').length" class="small">
        <summary>{{ of('new').length }} new</summary>
        <p class="transfer-list"><span v-for="i in of('new')" :key="i.ready.id"><TypeIcon :type="i.entry.type" /> {{ i.ready.name }}</span></p>
      </details>

      <ul class="transfer-notes small">
        <li v-if="plan.relations.add.length || plan.relations.change.length">
          Connections: {{ plan.relations.add.length }} new<template v-if="plan.relations.change.length">, {{ plan.relations.change.length }} updated</template>
        </li>
        <li v-if="plan.lists.added || plan.lists.renamed">
          Dropdown lists: <template v-if="plan.lists.added">{{ plan.lists.added }} new option(s)</template><template v-if="plan.lists.added && plan.lists.renamed">, </template><template v-if="plan.lists.renamed">{{ plan.lists.renamed }} renamed</template>
        </li>
      </ul>
      <label v-if="plan.world?.changed" class="check"><input v-model="plan.world.take" type="checkbox" /> Update the calendar and today's date</label>

      <details v-if="plan.warnings.length" class="small">
        <summary class="muted">{{ plan.warnings.length }} thing(s) in the file this app doesn't take, left out</summary>
        <ul><li v-for="w in plan.warnings" :key="w">{{ w }}</li></ul>
      </details>
      <p v-if="!anything" class="muted">Everything in the file is already here, the same.</p>
      <p v-if="state.readOnly && anything" class="error">Nothing is being saved right now, so nothing can be imported.</p>
      <p v-if="error" class="error">{{ error }}</p>
      <div class="actions">
        <button type="button" @click="close">Cancel</button>
        <button type="submit" class="primary" :class="{ 'is-busy': busy }" :disabled="busy || (anything && !!state.readOnly)">{{ busy ? 'Importing…' : anything ? 'Import' : main ? 'Open it' : 'Close' }}</button>
      </div>
    </form>
  </div>
</template>
