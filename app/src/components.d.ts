// Components registered for every template (main.ts), typed for vue-tsc.
import type Ico from './components/ui/Ico.vue'

declare module 'vue' {
  interface GlobalComponents {
    Ico: typeof Ico
  }
}
export {}
