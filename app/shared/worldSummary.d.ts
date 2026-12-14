// Types for shared/worldSummary.js (plain JavaScript, so the desktop's Node can load it without a build step).
export interface WorldSummary {
  entries: number
  /** The newest entry's last change (ISO), or null for an empty world. */
  lastChange: string | null
  /** Players who send their characters to it. */
  players: number
  /** The title of the GM world it follows (a player's world), or null. */
  follows: string | null
}
export function summarizeWorld(data: unknown): WorldSummary
