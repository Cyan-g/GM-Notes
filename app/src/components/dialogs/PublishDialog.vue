<script setup lang="ts">
// Share with players: host a live session on the local network and/or publish to a shared folder (Google Drive),
// after showing what would change. "Send now" writes to both and tells the players connected live. The GM can also
// host whenever the world opens and have changes sent to the session as they're made (sync.ts).
import { errorText } from '../../app/errors'
import { dateTimeText, timeText } from '../../app/dates'
import { ask } from '../../app/ask'
import { busy as run, isBusy } from '../../app/busy'
import TypeIcon from '../ui/TypeIcon.vue'
import { computed, ref, watch } from 'vue'
import { useDialog } from '../../composables/useDialog'
import { route } from '../../app/router'
import { SCHEMA } from '../../model/schema'
import { desktop } from '../../storage/desktop'
import { db } from '../../data/store'
import { finish, stage, tick } from '../../app/progress'
import { autoSend, hasChanges, hostErrorText, live, planPublish, publish, setSharing, type PublishPlan, type PublishTarget } from '../../sync/sync'

const open = defineModel<boolean>({ required: true })
const folder = ref<string | null>(null)
const plan = ref<PublishPlan | null>(null)
const busy = ref(''), error = ref(''), done = ref(''), hostError = ref('')
const hosting = computed(() => live.host.hosting)
const host = computed(() => (live.host.hosting ? live.host : null))

async function prepare() {
  error.value = ''; plan.value = null
  busy.value = 'Checking the live session and the shared folder…'
  try {
    folder.value = await desktop!.publish.folder()
    live.host = await desktop!.live.hostStatus()
  } finally { busy.value = '' }
  if (!folder.value && !hosting.value) return
  busy.value = 'Looking at what would be shared…'
  await stage('Share with players', 'Looking at what would be shared')
  try { plan.value = await planPublish(folder.value ? 'publish' : 'live') } catch (e) { error.value = errorText(e) } finally { busy.value = ''; finish() }
}
watch(open, v => { if (v) { done.value = ''; prepare() } }, { immediate: true })
// it closes when the page changes, and on Escape wherever the focus is
watch(() => route.current, () => { open.value = false })
const choose = () => run('pub-folder', 'Choosing the shared folder', async () => { if (await desktop!.publish.pick()) await prepare() })

const startHosting = () => run('host', 'Starting the live session', async () => {
  hostError.value = ''
  try { live.host = await desktop!.live.start(db().meta.title); live.hostError = '' } catch (e) { hostError.value = hostErrorText(e) }
  await prepare()
})
const stopHosting = () => run('host', 'Stopping the live session', async () => { await desktop!.live.stop(); live.host = { hosting: false }; await prepare() })
async function newCode() {
  if (!(await ask({ title: 'Make a new code?', text: 'Everyone connected is dropped and needs the new code to connect again.', yes: 'Make a new code', danger: true }))) return
  await run('new-code', 'Making a new code', async () => {
    await desktop!.live.newCode()
    live.host = await desktop!.live.hostStatus()
  })
}

const byType = computed(() => {
  const m = new Map<string, number>()
  for (const e of plan.value?.pub.entries ?? []) m.set(e.type, (m.get(e.type) ?? 0) + 1)
  return SCHEMA.filter(s => m.has(s.type)).map(s => ({ s, n: m.get(s.type)! }))
})
const when = (iso?: string | null) => (iso ? dateTimeText(iso) : 'never')
const nothingNew = computed(() => !!plan.value?.previous && !hasChanges(plan.value))
const sharing = computed(() => db().meta.sharing ?? {})
/** A session that hasn't had anything sent yet still needs a first send, even when the folder is up to date. */
const liveBehind = computed(() => !!host.value && host.value.published !== plan.value?.previous)
const targets = computed<PublishTarget[]>(() => [...(hosting.value ? ['live' as const] : []), ...(folder.value ? ['publish' as const] : [])])

async function go() {
  if (!plan.value) return
  error.value = ''
  busy.value = hosting.value ? 'Sending…' : 'Publishing…'
  try {
    const title = hosting.value ? 'Sending to the players' : 'Publishing'
    await stage(title, 'Writing the world')
    await publish(plan.value, (n, total) => { busy.value = `Copying pictures and files… ${n} / ${total}`; if (n === 1) void stage(title, 'Pictures and files', total); void tick(n) }, targets.value).finally(finish)
    const t = timeText(new Date())
    const players = host.value?.players.length ?? 0
    done.value = [
      hosting.value && `Sent at ${t} to ${players === 1 ? '1 player' : `${players} players`} connected (others get it when they connect).`,
      folder.value && `${hosting.value ? 'The shared folder too' : `Published at ${t}`}: players' apps pick it up once Google Drive has synced it.`,
    ].filter(Boolean).join(' ')
    await prepare()
  } catch (e) { error.value = errorText(e) } finally { busy.value = '' }
}
// the dialog frame: focus in and back, Tab kept inside, Esc and a click beside it (composables/useDialog)
const dlg = ref<HTMLElement>()
const { requestClose } = useDialog(dlg, () => { open.value = false })
</script>

<template>
  <div v-if="open" class="qs-backdrop" @mousedown.self="requestClose">
    <div ref="dlg" class="qs transfer publish">
      <header class="modal-head"><h2>Share with players</h2><span class="spacer" /><button type="button" class="x" title="Close (Esc)" @click="requestClose"><Ico n="close" /></button></header>
      <p class="muted small">Sends what players may know to their GM Notes: live to the players at your table (same network), and/or into a shared folder (e.g. a Google Drive folder shared with them as <i>Viewer</i>). Nothing ever comes back.</p>

      <section class="live-box" :class="{ on: hosting }">
        <h4>Live session <span v-if="host" class="live-dot">● hosting</span></h4>
        <template v-if="host">
          <p class="small">Players on this network find it under <b>Join a live session</b> (or type <b>{{ host.addresses[0] ?? 'this computer\'s address' }}{{ host.port === 47100 ? '' : `:${host.port}` }}</b>{{ host.addresses.length > 1 ? `; also ${host.addresses.slice(1).join(', ')}` : '' }}), then the code:</p>
          <p class="live-code"><code>{{ host.code }}</code> <button class="link-btn small" :class="{ 'is-busy': isBusy('new-code') }" :disabled="isBusy('new-code')" title="Players need the new code; everyone connected is dropped" @click="newCode">New code</button></p>
          <p class="small">{{ host.players.length ? `Connected: ${host.players.join(', ')}` : 'No players connected yet.' }}
            <span class="muted"> · last sent {{ when(host.published) }}</span></p>
          <div class="actions"><button type="button" :class="{ 'is-busy': isBusy('host') }" :disabled="isBusy('host')" @click="stopHosting">{{ isBusy('host') ? 'Stopping…' : 'Stop hosting' }}</button></div>
        </template>
        <template v-else>
          <p class="small">Players at your table on the same network (Wi-Fi) get the world straight from this app while you host. The code stays the same for this world, so they type it once.</p>
          <p v-if="hostError" class="error">{{ hostError }}</p>
          <div class="actions"><button type="button" class="primary" :class="{ 'is-busy': isBusy('host') }" :disabled="isBusy('host')" @click="startHosting">{{ isBusy('host') ? 'Starting…' : 'Start hosting' }}</button></div>
          <p class="muted small">The first time, Windows asks whether GM Notes may accept connections: allow it on private networks.</p>
        </template>
        <label class="small live-switch"><input type="checkbox" :checked="!!sharing.autoSend" @change="setSharing({ autoSend: ($event.target as HTMLInputElement).checked })" />
          <span><b>Send changes as I make them</b>: while hosting, what players may see goes out a few seconds after you change it.<template v-if="autoSend.busy"> <span class="spinner" aria-hidden="true" />Sending…</template><template v-if="sharing.autoSend && autoSend.error"> <span class="error">Last try: {{ autoSend.error }}</span></template></span></label>
        <label class="small live-switch"><input type="checkbox" :checked="!!sharing.hostOnOpen" @change="setSharing({ hostOnOpen: ($event.target as HTMLInputElement).checked })" />
          <span><b>Host every time this world opens</b>, so players reconnect on their own.</span></label>
      </section>

      <p class="small"><b>Shared folder:</b> <template v-if="folder">{{ folder }} <button class="link-btn small" :class="{ 'is-busy': isBusy('pub-folder') }" :disabled="isBusy('pub-folder')" @click="choose">Change…</button></template>
        <template v-else><span class="muted">none</span> <button class="link-btn small" :class="{ 'is-busy': isBusy('pub-folder') }" :disabled="isBusy('pub-folder')" @click="choose">Choose folder…</button></template><br />
        <span class="muted">Last published: {{ when(db().meta.lastPublished) }}</span></p>

      <p v-if="busy" class="muted" role="status"><span class="spinner" aria-hidden="true" />{{ busy }}</p>
      <template v-else-if="plan">
        <p class="muted small">Shared: every entry marked <b>Known to players</b>, without GM-only text, with the dropdown lists, the calendar, today's date, the ruleset and the travel paces. Campaigns go when known to players, so players can put their characters in them; those characters come back to you, read-only, while the players are connected live. Never: characters, sessions, encounters, or anything <b>GM only</b> (creatures go when known to players, e.g. companions).</p>
        <p class="small">{{ plan.pub.entries.length }} entries · {{ plan.pub.relations.length }} connections · {{ plan.sources.size }} pictures and files</p>
        <p class="publish-types small"><span v-for="t in byType" :key="t.s.type"><TypeIcon :type="t.s.type" /> {{ t.n }} {{ t.n === 1 ? t.s.label : t.s.plural }}</span></p>
        <template v-if="plan.previous">
          <p v-if="nothingNew" class="muted">Nothing changed since the last {{ folder ? 'publish' : 'send' }}.</p>
          <template v-else>
            <h4>Since the last {{ folder ? 'publish' : 'send' }}</h4>
            <details v-if="plan.added.length" class="small"><summary>{{ plan.added.length }} new</summary>
              <p class="transfer-list"><span v-for="e in plan.added" :key="e.id"><TypeIcon :type="e.type" /> {{ e.name }}</span></p></details>
            <details v-if="plan.changed.length" class="small"><summary>{{ plan.changed.length }} changed</summary>
              <p class="transfer-list"><span v-for="e in plan.changed" :key="e.id"><TypeIcon :type="e.type" /> {{ e.name }}</span></p></details>
            <details v-if="plan.removed.length" class="small" open><summary>{{ plan.removed.length }} no longer shared (players lose them)</summary>
              <p class="transfer-list"><span v-for="e in plan.removed" :key="e.id">{{ e.name }}</span></p></details>
            <p v-if="plan.worldChanged.length" class="small">Also changed: {{ plan.worldChanged.join(', ') }}.</p>
          </template>
        </template>
        <p v-else class="small">This is the first time this world is shared. Check that your secrets are marked <b>GM only</b> first.</p>
      </template>
      <p v-else-if="!error" class="muted small">Start hosting or choose a shared folder to share the world.</p>
      <p v-if="done" class="ok">{{ done }}</p>
      <p v-if="error" class="error">{{ error }}</p>
      <div class="actions">
        <button type="button" @click="open = false">Close</button>
        <button v-if="plan" class="primary" :class="{ 'is-busy': !!busy }" :disabled="!!busy" :title="targets.length === 2 ? 'To the live session and the shared folder' : undefined" @click="go">
          {{ hosting ? 'Send now' : 'Publish now' }}<template v-if="hosting && nothingNew && !liveBehind"> again</template>
        </button>
      </div>
    </div>
  </div>
</template>
