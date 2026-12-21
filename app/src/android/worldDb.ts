// A world's database on Android: the shared rules (shared/worldLogic.js) on the native SQLite plugin. Everything
// goes through one queue, so two calls never interleave their statements inside one save's transaction.
import { createLogic, runAsync, type Ctx, type Rule } from '../../shared/worldLogic'
import syncKeys from '../../electron/syncKeys.json'
import { SqlDriver } from './sqlDriver'

const L = createLogic(syncKeys, () => crypto.randomUUID())

export class AndroidWorldDb {
  private queue: Promise<unknown> = Promise.resolve()
  private constructor(private driver: SqlDriver, private ctx: Ctx) {}

  /** `name`: the database's name; `device`: this device's ID, written with each change made here. */
  static async open(name: string, device: string, readOnly = false) {
    const w = new AndroidWorldDb(await SqlDriver.open(name, readOnly), { device, readOnly })
    await w.run(L.init(w.ctx))
    return w
  }

  /** One rule at a time, in the order asked; a failed one doesn't stop the ones after it. */
  run<T>(rule: Rule<T>): Promise<T> {
    const next = this.queue.then(() => runAsync(rule, s => this.driver.step(s)))
    this.queue = next.catch(() => undefined)
    return next
  }

  allow(types: string[], kinds: string[]) { return this.run(L.allow(this.ctx, types, kinds)) }
  setting(key: string) { return this.run(L.setting(key)) }
  setSetting(key: string, value: unknown) { return this.run(L.setSetting(key, value)) }
  load() { return this.run(L.load()) }
  create(d: unknown, types: string[], kinds: string[]) { return this.run(L.create(this.ctx, d, types, kinds)) }
  save(c: unknown) { return this.run(L.save(this.ctx, c)) }
  logFile(rel: string, op: 'put' | 'delete', origin?: { at: string; device: string }) { return this.run(L.logFile(this.ctx, rel, op, origin)) }
  linesOf(keys: string[]) { return this.run(L.linesOf(keys)) }
  history(id: string) { return this.run(L.history(id)) }
  deleted() { return this.run(L.deleted()) }
  inHistory(paths: string[]) { return this.run(L.inHistory(paths)) }
  changeBatch(seq = 0, limit = 2000) { return this.run(L.changeBatch(this.ctx, seq, limit)) }
  startOwnLog() { return this.run(L.startOwnLog(this.ctx)) }
  newLog() { return this.run(L.newLog(this.ctx)) }
  ids() { return this.run(L.ids()) }
  logRestored(before: { entries: string[]; relations: string[] }) { return this.run(L.logRestored(this.ctx, before)) }
  integrity() { return this.run(L.integrity()) }
  /** A complete, consistent copy of the database in another file. */
  copyTo(absolutePath: string) {
    const next = this.queue.then(() => this.driver.copyTo(absolutePath))
    this.queue = next.catch(() => undefined)
    return next
  }
  /** Take another database file's contents in (a copy of a world from another device). */
  importFrom(absolutePath: string) {
    const next = this.queue.then(() => this.driver.importFrom(absolutePath))
    this.queue = next.catch(() => undefined)
    return next
  }
  async close() { await this.queue.catch(() => undefined); await this.driver.close() }
}
