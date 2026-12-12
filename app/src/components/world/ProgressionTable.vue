<script setup lang="ts">
// A class's or subclass's table by level (features, what grows, slots), under a heading that folds it away. The slot
// is the table's head and rows.
import ScrollTable from '../ui/ScrollTable.vue'

defineProps<{ title: string }>()
</script>

<template>
  <details class="class-table-wrap" open>
    <summary><h2>{{ title }}</h2></summary>
    <ScrollTable class="class-table-scroll">
      <table class="grid class-table"><slot /></table>
    </ScrollTable>
  </details>
</template>
