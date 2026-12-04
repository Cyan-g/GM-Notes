// What the app is waiting for, so every wait shows (file dialogs, worlds opening, hosting, pairing…). A job runs under
// a key: while it runs, `isBusy(key)` is true, so the button that started it shows a spinner (the .is-busy class) and
// is disabled, and a second click doesn't start it again. A job that takes longer than a moment also puts the
// progress toast up (progress.ts) with what's going on, unless another job's bar is already up.
import { computed, reactive } from 'vue'
import { finish, progress, stage } from './progress'

const running = reactive(new Set<string>())
/** Whether the job of a key is running. */
export const isBusy = (key: string) => running.has(key)
/** Whether any job is: the pointer shows it (App.vue). */
export const anyBusy = computed(() => running.size > 0)
/** How long a job runs before its toast shows: quicker ones only show on their button. */
const TOAST_AFTER = 400

/** Runs a job under a key (nothing if it's already running), with `title` on the toast if it takes a while. */
export async function busy<T>(key: string, title: string, job: () => Promise<T>): Promise<T | undefined> {
  if (running.has(key)) return undefined
  running.add(key)
  let shown = false
  const timer = setTimeout(() => { if (running.has(key) && !progress.active) { shown = true; void stage(title, '') } }, TOAST_AFTER)
  try { return await job() } finally {
    clearTimeout(timer)
    running.delete(key)
    if (shown && progress.title === title) finish()
  }
}
