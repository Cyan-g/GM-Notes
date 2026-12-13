// The optional lock on GM worlds on a computer a GM shares with a player (Share → A player on this computer): a 4–6
// digit PIN, kept only as a salted hash in this computer's settings (config.json), never in a world. A door lock that
// keeps honest people out, not a safe: the world files stay readable on disk. main.cjs decides what it guards.
const crypto = require('node:crypto')

/** scrypt's cost: slow enough that trying every PIN through the app takes a while, quick enough to type one. */
const SCRYPT = { N: 1 << 14, r: 8, p: 1 }

/** A PIN is 4 to 6 digits. */
const validPin = pin => typeof pin === 'string' && /^\d{4,6}$/.test(pin)

const hashPin = (pin, salt) => crypto.scryptSync(pin, salt, 32, SCRYPT).toString('base64')

/** What config.json keeps of a new PIN: a random salt and the hash, never the PIN. */
function makeLock(pin) {
  if (!validPin(pin)) throw new Error('A PIN is 4 to 6 digits.')
  const salt = crypto.randomBytes(16).toString('base64')
  return { salt, hash: hashPin(pin, salt) }
}

/** Whether `pin` is the one the lock was made with. */
function checkPin(lock, pin) {
  if (!lock || typeof lock.salt !== 'string' || typeof lock.hash !== 'string' || !validPin(pin)) return false
  const a = Buffer.from(hashPin(pin, lock.salt), 'base64'), b = Buffer.from(lock.hash, 'base64')
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}

/** How long the answer waits after `fails` wrong PINs in a row: not at all for the first three, then a second more for
 * each, at most 30 seconds. */
const waitAfter = fails => (fails < 3 ? 0 : Math.min(30, fails - 2) * 1000)

/**
 * Whether a world's folder may open now: any, when there's no PIN or it was typed; while locked only a players' world
 * (`players(dir)`: one that follows a GM's, one made as a player, a folder with no world in it yet).
 */
const mayOpen = ({ lock, unlocked, players }, dir) => !lock || unlocked || (!!dir && !!players(dir))

module.exports = { validPin, makeLock, checkPin, waitAfter, mayOpen }
