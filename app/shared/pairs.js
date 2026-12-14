// How a world's pairings are kept (the app's config.devices), shared by the desktop (electron/main.cjs, devices.cjs)
// and the Android app (src/android/bridge.ts, devicesClient.ts).
//
// config.devices[worldId] = { key, peers: { [deviceId]: { name, host, port, got, log, since, key? } } }
// `key` is the world's sync key on this device: made here when pairing starts, or the first one a pairing brought.
// A pairing that brings another key (a second computer that made its own) keeps it on that device (`peers[id].key`),
// so the world's other pairings stay: a phone can sync with two computers that were never paired with each other.

/** The sync key (base64) to talk to device `id` of a world with: its own, else the world's. */
export function peerKey(pair, id) {
  return pair?.peers?.[id]?.key ?? pair?.key ?? null
}

/** The world's pairings with one more device (`got`: what pairing brought, `peer`: what to keep of the device). */
export function addPairing(pair, got, peer) {
  const peers = { ...(pair?.peers ?? {}) }
  if (!pair?.key || pair.key === got.key) {
    peers[got.device] = { ...peer }
    return { key: got.key, peers }
  }
  peers[got.device] = { ...peer, key: got.key }
  return { key: pair.key, peers }
}
