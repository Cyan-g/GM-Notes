// Types for shared/worldLogic.js (plain JavaScript, so the desktop's Node can load it without a build step).
export const FILE: string
export const SCHEMA: string
export const LOGGED_FILE: RegExp
export function rowToEntry(r: Record<string, unknown>): Record<string, unknown>
export function rowToRelation(r: Record<string, unknown>): Record<string, unknown>

/** One statement a rule asks for: exec (no answer), run, get (one row or undefined), all (every row). */
export type Statement = [kind: 'exec' | 'run' | 'get' | 'all', sql: string, params: unknown[]]
export type Rule<T> = Generator<Statement, T, any>
export function runSync<T>(gen: Rule<T>, step: (s: Statement) => unknown): T
export function runAsync<T>(gen: Rule<T>, step: (s: Statement) => Promise<unknown>): Promise<T>

export interface Ctx { device: string; readOnly: boolean }
export interface Logic {
  init(ctx: Ctx): Rule<void>
  tx<T>(body: () => Rule<T>): Rule<T>
  setting(key: string): Rule<any>
  setSetting(key: string, value: unknown): Rule<void>
  allow(ctx: Ctx, types: string[], kinds: string[]): Rule<void>
  load(): Rule<{ data: any; rev: number }>
  create(ctx: Ctx, d: any, types: string[], kinds: string[]): Rule<number>
  save(ctx: Ctx, c: any): Rule<number>
  logFile(ctx: Ctx, rel: string, op: 'put' | 'delete', origin?: { at: string; device: string }): Rule<void>
  logState(): Rule<{ log: string; seq: number }>
  changesSince(seq?: number, limit?: number): Rule<any[]>
  changeBatch(ctx: Ctx, seq?: number, limit?: number): Rule<any>
  linesOf(keys: string[]): Rule<Record<string, { at: string; device: string }>>
  newLog(ctx: Ctx): Rule<void>
  startOwnLog(ctx: Ctx): Rule<void>
  ids(): Rule<{ entries: string[]; relations: string[] }>
  logRestored(ctx: Ctx, before: { entries: string[]; relations: string[] }): Rule<void>
  history(id: string): Rule<{ saved: string; deleted: boolean; entry: any }[]>
  deleted(): Rule<{ saved: string; entry: any }[]>
  inHistory(paths: string[]): Rule<string[]>
  integrity(): Rule<string>
}
export function createLogic(keys: { playKeys: string[]; localPlay: string[]; localMeta: string[] }, newId: () => string): Logic
