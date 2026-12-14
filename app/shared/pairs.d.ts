// Types for shared/pairs.js (plain JavaScript, so the desktop's Node can load it without a build step).
export interface PairLike<P extends { key?: string } = { key?: string }> { key: string; peers: Record<string, P> }
/** The sync key (base64) to talk to device `id` of a world with: its own, else the world's. */
export function peerKey(pair: PairLike | undefined | null, id: string): string | null
/** The world's pairings with one more device (`got`: what pairing brought, `peer`: what to keep of the device). */
export function addPairing<P extends { key?: string }>(pair: PairLike<P> | undefined | null, got: { key: string; device: string }, peer: Omit<P, 'key'>): PairLike<P>
