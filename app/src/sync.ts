// Sharing the world with players through a shared folder (e.g. a Google Drive folder shared as "viewer"), one way:
// - The DM publishes: <shared folder>/<world id>/world.json (what players may know) plus files/<hash><ext> for the
//   pictures and files, named by their content so the sync service only moves what changed.
// - A player's world follows one published world: it checks on start and every few minutes, and an update replaces
//   the shared entries (read-only on the player's side), removes what's no longer shared, updates the lists, the
//   calendar, today's date and the ruleset, and leaves everything of the player's own alone (characters, notes, sessions…).
// - Live sessions (electron/live.cjs) carry the same publish over the local network: the DM hosts, "Send now" writes
//   the publish for the session (and the shared folder, if the world has one) and tells the connected players, whose
//   app reads it from the DM instead of the folder while connected. The DM can host whenever the world opens, and
//   have changes sent on their own a few seconds after they're made.
// - The party: the characters in campaigns players know of go out as NPCs (partySync.ts), so each player sees the
//   others' (their own app leaves out its own); and which characters the DM took out of a campaign, for their players.
// The parts are in sync/: common.ts (what a publish is), publish.ts (the DM's side), follow.ts (a player's side) and
// live.ts (live sessions). This file gathers them, so everything keeps importing from './sync'.
export * from './sync/common'
export * from './sync/publish'
export * from './sync/follow'
export * from './sync/live'
