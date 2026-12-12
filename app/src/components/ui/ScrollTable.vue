<script setup lang="ts">
// The box a table.grid scrolls in: a wide table scrolls sideways, and its column heads stick at the top (styles/app/ui.css).
// `framed` draws it on a panel of its own (a list page's table); `capped` stops it at --table-max-h (22rem) and the
// rows scroll inside (a spellbook's list). On a page that is only a table it fills the window (.table-page, styles/app/ui.css).
defineProps<{ framed?: boolean; capped?: boolean }>()
</script>

<template>
  <div class="table-scroll" :class="{ 'table-wrap': framed, capped }"><slot /></div>
</template>
