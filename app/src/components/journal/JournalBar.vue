<script setup lang="ts">
// A campaign journal's bar, as a book or plain: its name (in the top bar), the current-campaign mark, where it's open,
// the buttons to the cover, the stop before and after and the last one, and the campaign's Edit page.
import InTopBar from '../ui/InTopBar.vue'
import AppIcon from '../ui/AppIcon.vue'
import { computed } from 'vue'
import type { Entry } from '../../model/types'
import { setCurrentCampaign } from '../../world/sessions'
import { hrefEntry, hrefList } from '../../app/router'
import { state } from '../../data/store'
import { isShared } from '../../sync/sync'

/** `page`: the stop open (0 the cover), `last` the last one's (the next session's blank page). */
const props = defineProps<{ campaign: Entry; page: number; last: number; where: string; whereShort: string }>()
const emit = defineEmits<{ go: [number] }>()
const editable = computed(() => !state.readOnly && !isShared(props.campaign))
const isCurrent = computed(() => state.db?.meta.currentCampaign === props.campaign.id)
</script>

<template>
  <header class="journal-head">
    <div class="journal-name">
      <nav class="crumbs"><a class="crumb-root" :href="hrefList('campaign')">Campaigns</a></nav>
      <InTopBar><h1 class="journal-title">{{ campaign.name }}</h1></InTopBar>
    </div>
    <span class="spacer" />
    <!-- the campaign the app's Campaign menu opens (and home shows): marked here -->
    <button type="button" class="chip-btn journal-current" :class="{ on: isCurrent }" :title="isCurrent ? 'The Campaign menu opens this journal' : 'Open this journal from the Campaign menu'" @click="setCurrentCampaign(isCurrent ? undefined : campaign.id)">
      <AppIcon ui="star" :class="{ off: !isCurrent }" /> <span class="jlabel">{{ isCurrent ? 'Current campaign' : 'Make current' }}</span></button>
    <span class="muted small journal-where"><span class="jlong">{{ where }}</span><span class="jshort">{{ whereShort }}</span></span>
    <div class="journal-nav">
      <button type="button" class="jump jfirst" title="Page 1: the campaign and its party (Home)" aria-label="The first page" :disabled="page <= 0" @click="emit('go', 0)"><Ico n="first" /><span class="jlabel">Party</span></button>
      <button type="button" class="jprev" title="The page before (←)" aria-label="The page before" :disabled="page <= 0" @click="emit('go', page - 1)"><Ico n="back" /></button>
      <button type="button" class="jnext" title="The page after (→)" aria-label="The page after" :disabled="page >= last" @click="emit('go', page + 1)"><Ico n="play" /></button>
      <button type="button" class="jump jlast" title="The last page: the next session's (End)" aria-label="The last page" :disabled="page >= last" @click="emit('go', last)"><Ico n="last" /><span class="jlabel">Last</span></button>
    </div>
    <a v-if="editable" class="button journal-edit" :href="hrefEntry(campaign.id, true)" title="The campaign's own details: party, status, colour" aria-label="Edit the campaign"><Ico n="edit" /><span class="jlabel">Campaign</span></a>
  </header>
</template>
