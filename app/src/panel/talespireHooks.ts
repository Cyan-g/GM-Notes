// What TaleSpire calls in the panel: the handlers its manifest names (electron/talespireInstall.cjs), as functions on
// the page. They take TaleSpire's news and keep the latest; step 7 of the plan sends it on to GM Notes (POST /ts) for
// the tracker's suggestions. Outside TaleSpire nothing calls them.
import type { TsCreatureEvent, TsInitiativeEvent } from './talespire'

/** The latest of each kind TaleSpire sent, for a look in the developer tools until something uses it. */
export const lastNews: { state?: unknown; creature?: TsCreatureEvent; initiative?: TsInitiativeEvent } = {}

const g = globalThis as unknown as Record<string, (ev: never) => void>
g.onStateChangeEvent = (ev: unknown) => { lastNews.state = ev }
g.onCreatureStateChange = (ev: TsCreatureEvent) => { lastNews.creature = ev }
g.onInitiativeEvent = (ev: TsInitiativeEvent) => { lastNews.initiative = ev }
