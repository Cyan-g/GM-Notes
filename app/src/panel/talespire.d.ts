// The parts of TaleSpire's Symbiote API (version 0.1) the panel uses, as TaleSpire injects them into the page (`TS`,
// once the Symbiote has started). Written by hand: Bouncyrock publishes no typings. Shapes as documented at
// https://symbiote-docs.talespire.com/api_doc_v0_1.md.html and as seen in TaleSpire on 2026-12-21
// (review/2026-12-21 TaleSpire symbiote.md, section 5a).

export interface TsFragment { id: string }
/** A point on the board (in tiles; `locId`: the sub-board, points on different ones don't compare). */
export interface TsPosition { locId?: number; x: number; y: number; z: number }
export interface TsStat { name: string; value: number; max: number }
export interface TsCreatureInfo {
  id: string
  name: string
  isUnique: boolean
  link: string
  hp: TsStat
  stats: TsStat[]
  torchIsOn: boolean
  ownerIds: string[]
  position?: TsPosition
}
/** A ruler as measured: a line's points, or a sphere's, cone's (or box's) start and end, a cone's angle. */
export interface TsRulerInfo { id: string; beingEdited: boolean; positions?: TsPosition[]; startPosition?: TsPosition; endPosition?: TsPosition; angle?: number }
export interface TsInitiativeQueue {
  items: { id: string; name: string; kind: 'creature' }[]
  /** The one whose turn it is; -1 before initiative starts. */
  activeItemIndex: number
}
export interface TsClientInfo { id: string; clientMode: 'gm' | 'player' | 'spectator'; player: { id: string; name: string } }

/** An event a subscription named in the manifest gets. */
export interface TsEvent<K extends string, P> { kind: K; payload: P }
export type TsCreatureEvent =
  | TsEvent<'creatureHpChanged', { id: string; hp: TsStat }>
  | TsEvent<'creatureNameChanged', { id: string; name: string }>
  | TsEvent<'creatureAdded' | 'creatureRemoved', { id: string }>
  | TsEvent<string, unknown>
export type TsInitiativeEvent = TsEvent<'initiativeQueue', TsInitiativeQueue>
export type TsStateEvent = { kind: 'hasInitialized' | 'hasEnteredForeground' | 'willEnterBackground' | 'willShutdown' }

export interface TalespireApi {
  clients: {
    whoAmI(): Promise<TsFragment>
    getMoreInfo(clients: (TsFragment | string)[]): Promise<TsClientInfo[]>
  }
  creatures: {
    getMoreInfo(creatures: (TsFragment | string)[]): Promise<TsCreatureInfo[]>
    /** The minis the GM has selected (0 to 50). */
    getSelectedCreatures(): Promise<TsFragment[]>
  }
  initiative: {
    getQueue(): Promise<TsInitiativeQueue>
  }
  rulers: {
    /** Switches this client to measuring with a ruler of that kind ('sphere', 'line', 'cone'; the docs name no more). */
    startRuler(kind: string): Promise<string>
    getLocalRuler(): Promise<TsFragment & { client?: TsFragment }>
    getMoreInfo(rulers: (TsFragment | string)[]): Promise<TsRulerInfo[]>
  }
  units: {
    /** The campaign's ruler units: their name ("ft") and how many make a tile. */
    getDistanceUnitsForThisCampaign(): Promise<{ name: string; numberPerTile: number }>
  }
}

declare global {
  /** TaleSpire's API: only there when the page runs in TaleSpire, after it has started. */
  // eslint-disable-next-line no-var
  var TS: TalespireApi | undefined
}
