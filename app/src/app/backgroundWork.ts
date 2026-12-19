// Work that has started should finish even if the app leaves the screen: a sync catching up, a world or its pictures
// being copied, a publish taken in, an update downloading. On a phone, Android freezes an app soon after it goes to
// the background; while any work here is running, the phone keeps the app going with a notification that says what's
// running (android/backgroundWork.ts, WorkService.java). Nothing new is started for the background: when the last
// piece of work ends, Android may pause the app again. On a computer nothing needs doing (the window's timers aren't
// slowed when it's hidden: electron/main.cjs), so the keeper is never set there.

/** What keeps the app running (set by the phone's bridge). */
export interface Keeper {
  /** Work is running: `text` says what, `done` of `total` how far (total 0: no count). */
  show(text: string, done: number, total: number): void
  /** No work is running any more. */
  done(): void
}

let keeper: Keeper | null = null
export function setKeeper(k: Keeper) { keeper = k }

interface Job { text: string; done: number; total: number }
const jobs = new Map<number, Job>()
let nextId = 0
let shown = 0
let timer: ReturnType<typeof setTimeout> | undefined

/** Tells the keeper, at most once a second while work runs (a progress tick each time would be too many). */
function tell(now = false) {
  if (!keeper) return
  if (!jobs.size) { clearTimeout(timer); timer = undefined; keeper.done(); return }
  const wait = now ? 0 : Math.max(0, 1000 - (Date.now() - shown))
  if (timer) { if (!now) return; clearTimeout(timer) }
  timer = setTimeout(() => {
    timer = undefined
    if (!jobs.size || !keeper) return
    shown = Date.now()
    // the newest piece of work, and how many others run beside it
    const j = [...jobs.values()].at(-1)!
    keeper.show(jobs.size > 1 ? `${j.text} (and ${jobs.size - 1} more)` : j.text, j.done, j.total)
  }, wait)
}

/** A piece of work that has started: say how far it has got, and end it (done or failed). */
export interface Work {
  progress(done: number, total: number, text?: string): void
  end(): void
}

/** Starts a piece of work (`text`: what it is, as the notification says it: "Syncing with Desk PC"). */
export function startWork(text: string): Work {
  const id = nextId++
  jobs.set(id, { text, done: 0, total: 0 })
  tell(true)
  let over = false
  return {
    progress(done, total, t) {
      const j = jobs.get(id)
      if (!j) return
      Object.assign(j, { done, total }, t ? { text: t } : {})
      tell()
    },
    end() { if (over) return; over = true; jobs.delete(id); tell(true) },
  }
}

/** Runs `job` as a piece of work, ended whatever happens; `job` gets the work to tell its progress. */
export async function keepWorking<T>(text: string, job: (w: Work) => Promise<T>): Promise<T> {
  const w = startWork(text)
  try { return await job(w) } finally { w.end() }
}
