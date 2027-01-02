// Types for shared/w2g.js (plain JavaScript, so the desktop's Node can load it without a build step).
/** Whether a key is set (the key itself never comes back), and the room's link ('' for none). */
export interface W2gStatus { key: boolean; room: string }
export interface W2gConfig { key?: string; room?: string }
export interface W2g {
  status(): W2gStatus
  set(c: W2gConfig): Promise<W2gStatus>
  newRoom(url?: string): Promise<W2gStatus>
  play(x: { url: string; title?: string; queue?: boolean }): Promise<W2gStatus & { made: boolean }>
}
export const W2G_API: string
export const W2G_ROOMS: string
export function roomId(text: string): string | null
export function createW2g(hooks: { load: () => W2gConfig; save: (c: W2gConfig) => unknown; post: (url: string, body: unknown) => Promise<{ status: number; data: unknown }>; api?: string }): W2g
