// Progress of a long job (exporting, importing, starting a world from a file), shown as a bar by ProgressBar.vue.
// A job runs in steps; between steps the page gets to draw, at most every 50 ms so small jobs don't slow down.
import { reactive } from 'vue'
import { startWork, type Work } from './backgroundWork'

export const progress = reactive({ active: false, title: '', label: '', done: 0, total: 0 })

let lastPaint = 0
/** Jobs that run in the background (a player's character arriving): no bar. */
let quiet = 0
const paint = () => new Promise<void>(r => setTimeout(r, 0))

/** Starts a job (or a new part of it): the bar shows `title`, and the part's `label`. `total` 0: no count yet. */
export async function stage(title: string, label: string, total = 0) {
  if (quiet) return
  Object.assign(progress, { active: true, title, label, done: 0, total })
  work?.progress(0, total, label ? `${title}: ${label}` : title)
  lastPaint = performance.now()
  await paint()
}
/** One step of the current part done. */
export async function tick(done = progress.done + 1) {
  if (quiet) return
  progress.done = done
  work?.progress(done, progress.total)
  if (performance.now() - lastPaint > 50) { lastPaint = performance.now(); await paint() }
}
/** Jobs under withProgress that are running: one inside another (a copy that moves a world) keeps the bar up until the
 * outer one ends. */
let depth = 0
/** The outermost withProgress job, as work that finishes even if the app leaves the screen (app/backgroundWork.ts). */
let work: Work | undefined
/** The job is over (done or failed); inside a withProgress job the bar stays up until that ends. */
export function finish() { if (!depth) progress.active = false }

/** Runs a job without the bar (its steps don't show). */
export async function silently<T>(job: () => Promise<T>): Promise<T> {
  quiet++
  try { return await job() } finally { quiet-- }
}
/** Runs a job with the bar up, taking it down at the end whatever happens. */
export async function withProgress<T>(title: string, job: () => Promise<T>): Promise<T> {
  if (!depth++) work = startWork(title)
  try { await stage(title, ''); return await job() } finally { if (!--depth) { finish(); work?.end(); work = undefined } }
}
