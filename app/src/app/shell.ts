// What the screen's shape asks of the layout, shared by the stylesheets (html.short) and the components (`short`).
import { nextTick, ref } from 'vue'
import { Capacitor } from '@capacitor/core'

/** True in the TaleSpire panel (panel.html, src/panel): GM Notes in TaleSpire's narrow side panel. */
export const inPanel = typeof document !== 'undefined' && document.documentElement.classList.contains('panel')
/** In a player's TaleSpire panel: the one character it may change (their current one, saved through GM Notes); null
 * elsewhere, and in the GM's panel, which changes the fight only (panelFight). */
export const panelOwn = ref<string | null>(null)
/** Whether an entry is only shown here: in the panel, anything but the player's own character. */
/** In the TaleSpire panel, once TaleSpire's API is there (it isn't in a browser): what only TaleSpire can do shows. */
export const talespireHere = ref(false)
/** In the GM's TaleSpire panel: true when it may change the fight (the tracker, saved through GM Notes). */
export const panelFight = ref(false)
export const panelLocked = (id: string | undefined) => inPanel && (!id || id !== panelOwn.value)
/** True in the Android app: no printing, no folders of the computer. */
export const android = Capacitor.isNativePlatform()

/** A screen no taller than this is "short": a landscape phone, or a small window. */
export const SHORT_PX = 500
/** True on a short screen: sticky headers let go, dialogs fill the screen, the top bar is one row. */
export const short = ref(false)
/** A screen no wider than this is narrow enough for the phone layouts too (a phone held upright, a slim window). */
export const NARROW_PX = 600
/** True on a phone-sized screen, short or narrow: guided screens (the character creator) go one column, one decision
 * a page (html.phone). */
export const phone = ref(false)
/** The system's font size setting (Android), 1 = normal; multiplied into --fs-k by theme.ts. */
export const sysScale = ref(1)

let mq: MediaQueryList | undefined
let phoneMq: MediaQueryList | undefined
const apply = (v: boolean) => { short.value = v; document.documentElement.classList.toggle('short', v) }
const applyPhone = (v: boolean) => { phone.value = v; document.documentElement.classList.toggle('phone', v) }

export function startShell() {
  mq = matchMedia(`(max-height: ${SHORT_PX}px)`)
  const set = () => apply(mq!.matches)
  set()
  mq.addEventListener('change', set)
  phoneMq = matchMedia(`(max-height: ${SHORT_PX}px), (max-width: ${NARROW_PX}px)`)
  const setPhone = () => applyPhone(phoneMq!.matches)
  setPhone()
  phoneMq.addEventListener('change', setPhone)
}

/** Runs `job` with the page laid out as on a larger screen, then as the screen is again: printing from a short
 * window, where the page's heading would be in the top bar (InTopBar.vue), which doesn't print. */
export async function withFullLayout<T>(job: () => Promise<T>): Promise<T> {
  if (!short.value && !phone.value) return job()
  apply(false); applyPhone(false)
  await nextTick()
  try { return await job() } finally { apply(mq?.matches ?? false); applyPhone(phoneMq?.matches ?? false) }
}
