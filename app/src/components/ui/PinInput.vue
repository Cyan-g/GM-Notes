<script setup lang="ts">
// A box for a 4–6 digit PIN (the lock on GM worlds, data/lock.ts): digits only, hidden as they're typed, the number pad
// on a touchscreen, and never offered to the browser's autofill.
import { nextTick, onMounted, ref } from 'vue'

const pin = defineModel<string>({ required: true })
const props = defineProps<{ label: string; autofocus?: boolean }>()
const box = ref<HTMLInputElement>()
onMounted(() => { if (props.autofocus) void nextTick(() => box.value?.focus()) })
function digits(ev: Event) {
  const box = ev.target as HTMLInputElement
  box.value = box.value.replace(/\D/g, '').slice(0, 6)
  pin.value = box.value
}
</script>

<template>
  <input ref="box" class="pin-input" type="password" inputmode="numeric" autocomplete="off" maxlength="6" :value="pin" :aria-label="label" :placeholder="label" @input="digits" />
</template>
