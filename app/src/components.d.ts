// Components registered for every template (main.ts), typed for vue-tsc.
import type Ico from './components/Ico.vue'

declare module 'vue' {
  interface GlobalComponents {
    Ico: typeof Ico
  }
}
export {}
