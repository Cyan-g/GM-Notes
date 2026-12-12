// What the screen's shape asks of the layout, shared by the stylesheets (html.short) and the components (`short`).
import { ref } from 'vue'
import { Capacitor } from '@capacitor/core'

/** True in the Android app: no printing, no folders of the computer. */
export const android = Capacitor.isNativePlatform()

/** A screen no taller than this is "short": a landscape phone, or a small window. */
export const SHORT_PX = 500
/** True on a short screen: sticky headers let go, dialogs fill the screen, the top bar is one row. */
export const short = ref(false)
/** The system's font size setting (Android), 1 = normal; multiplied into --fs-k by theme.ts. */
export const sysScale = ref(1)

export function startShell() {
  const mq = matchMedia(`(max-height: ${SHORT_PX}px)`)
  const set = () => { short.value = mq.matches; document.documentElement.classList.toggle('short', mq.matches) }
  set()
  mq.addEventListener('change', set)
}
