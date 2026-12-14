// Carries out the statements of the shared world rules (shared/worldLogic.js) on Android's SQLite, through the
// @capacitor-community/sqlite plugin. One connection per open world.
import { CapacitorSQLite, SQLiteConnection, type SQLiteDBConnection } from '@capacitor-community/sqlite'
import type { Statement } from '../../shared/worldLogic'

const sqlite = new SQLiteConnection(CapacitorSQLite)

/** The statements of a schema one by one (the plugin splits a script itself, but comments with a ";" in them fool it). */
const statements = (script: string) => script.split('\n').filter(l => !/^\s*--/.test(l)).join('\n').split(/;\s*\n/).map(s => s.trim()).filter(Boolean)

export class SqlDriver {
  private constructor(private db: SQLiteDBConnection, readonly name: string, private readOnly: boolean) {}

  /** Open (or create) the database called `name`. */
  static async open(name: string, readOnly: boolean) {
    const open = (await sqlite.isConnection(name, readOnly)).result
    let db: SQLiteDBConnection
    try {
      db = open ? await sqlite.retrieveConnection(name, readOnly) : await sqlite.createConnection(name, false, 'no-encryption', 1, readOnly)
    } catch (e) {
      // two opens of the same world at once (a list and a create): the second takes the connection the first made
      if (!/already exists/i.test(String((e as Error)?.message ?? e))) throw e
      try { db = await sqlite.retrieveConnection(name, readOnly) } catch {
        // left open by the page before a reload (the native side keeps connections the page has forgotten): the
        // plugin closes what the page doesn't know of, then it opens afresh
        await sqlite.checkConnectionsConsistency().catch(() => undefined)
        db = await sqlite.createConnection(name, false, 'no-encryption', 1, readOnly)
      }
    }
    await db.open()
    return new SqlDriver(db, name, readOnly)
  }
  /** Delete the database called `name` for good (nothing may have it open: both connections are closed first). */
  static async deleteDatabase(name: string) {
    for (const ro of [false, true]) { try { await sqlite.closeConnection(name, ro) } catch { /* not open */ } }
    // the plugin deletes through an open connection
    try {
      const db = (await sqlite.isConnection(name, false)).result ? await sqlite.retrieveConnection(name, false) : await sqlite.createConnection(name, false, 'no-encryption', 1, false)
      await db.open()
      await db.delete()
    } catch { /* there was none */ }
    try { await sqlite.closeConnection(name, false) } catch { /* closed with it */ }
  }
  async close() {
    try { await sqlite.closeConnection(this.name, this.readOnly) } catch { /* already closed */ }
  }

  /** One statement of a rule. */
  async step([kind, sql, params]: Statement): Promise<unknown> {
    if (kind === 'exec') return this.exec(sql)
    if (kind === 'run') { await this.db.run(sql, params as unknown[], false); return undefined }
    const rows = (await this.db.query(sql, params as unknown[])).values ?? []
    return kind === 'get' ? rows[0] : rows
  }
  private async exec(sql: string) {
    const t = sql.trim()
    if (/^BEGIN/i.test(t)) return void await this.db.beginTransaction()
    if (/^COMMIT/i.test(t)) return void await this.db.commitTransaction()
    if (/^ROLLBACK/i.test(t)) return void await this.db.rollbackTransaction()
    // Android keeps its own journal settings: these may be refused, which is fine.
    for (const s of statements(t)) {
      // a read-only connection needs no settings, and the plugin refuses every statement on one (another world's
      // summary or entries, read by "Which is this?" and Copy to another world)
      if (this.readOnly && /^PRAGMA/i.test(s)) continue
      if (/^PRAGMA journal_mode/i.test(s)) { try { await this.db.query('PRAGMA journal_mode = DELETE') } catch { /* kept as it is */ } continue }
      await this.db.execute(s, false)
    }
  }
  /** Replace what this database holds with another database file's tables (same schema; the file is read, not changed). */
  async importFrom(absolutePath: string) {
    await this.db.execute(`ATTACH DATABASE '${absolutePath.replace(/'/g, "''")}' AS src`, false)
    try {
      const tables = ((await this.db.query("SELECT name FROM src.sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")).values ?? []).map(r => String(r.name))
      // all or nothing: one transaction, with the foreign keys checked at its end (a failed copy leaves the database as it was)
      const q = (t: string) => `"${t.replace(/"/g, '""')}"`
      const script = ['PRAGMA defer_foreign_keys = ON;', ...tables.map(t => `DELETE FROM main.${q(t)};`), ...tables.map(t => `INSERT INTO main.${q(t)} SELECT * FROM src.${q(t)};`)].join('\n')
      await this.db.execute(script, true)
    } finally { await this.db.execute('DETACH DATABASE src', false).catch(() => undefined) }
  }
  /** A copy of the whole database in another file (the folder must exist; the file must not). */
  async copyTo(absolutePath: string) {
    await this.db.run('VACUUM INTO ?', [absolutePath], false)
  }
}
