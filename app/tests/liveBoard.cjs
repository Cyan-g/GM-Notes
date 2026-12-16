// The board over a live session, a GM and a player on this computer: npx jiti tests/liveBoard.cjs
// The GM puts a board up and the player hears it (and gets it on connecting); a buy goes to the GM's window and its
// answer back to the player; no board, wrong requests and taking the board down behave.
const assert = require('node:assert')
const fs = require('node:fs'), os = require('node:os'), path = require('node:path')
const { createLive } = require('../electron/live.cjs')

const sleep = ms => new Promise(r => setTimeout(r, ms))
async function until(what, ok, ms = 5000) {
  const t = Date.now()
  while (!ok()) { if (Date.now() - t > ms) throw new Error(`waited too long for ${what}`); await sleep(20) }
}

;(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gm-board-'))
  const gmGot = [], playerGot = []
  const gm = createLive({ send: (ch, data) => gmGot.push([ch, data]), saveLiveHost() {}, saveLiveDevice() {} })
  const player = createLive({ send: (ch, data) => playerGot.push([ch, data]), saveLiveHost() {}, saveLiveDevice() {} })
  const code = gm.newCode()
  const h = await gm.startHost({ worldId: 'gm-world', title: 'Test', dir, code })
  try {
    // a board put up before anyone connects comes with the connection
    const shop = { kind: 'shop', id: 'forge', name: 'Forge', lines: [{ at: 0, item: { id: 'sword', name: 'Sword' }, price: 1500, stock: 2 }], buys: ['Weapon'], markup: 1.5, rev: 1 }
    assert.deepEqual(gm.setBoard(JSON.stringify(shop)), { ok: true, players: 0 })
    player.followLive({ worldId: 'gm-world', host: '127.0.0.1', port: h.port, code, who: 'Sam', me: 'player-world' })
    await until('connected', () => player.playerStatus().state === 'connected')
    await until('the board on connecting', () => playerGot.some(([ch]) => ch === 'live:board'))
    assert.deepEqual(JSON.parse(playerGot.find(([ch]) => ch === 'live:board')[1]), shop)

    // a new board reaches the connected player
    gm.setBoard(JSON.stringify({ ...shop, rev: 2 }))
    await until('the new board', () => playerGot.filter(([ch]) => ch === 'live:board').length === 2)
    assert.equal(JSON.parse(playerGot.filter(([ch]) => ch === 'live:board')[1][1]).rev, 2)

    // a buy: to the GM's window with a number, the GM's answer back to the player
    const asked = player.trade(JSON.stringify({ world: 'player-world', character: 'mira', action: 'buy', at: 0, item: 'sword', rev: 2 }))
    await until('the trade at the GM', () => gmGot.some(([ch]) => ch === 'live:trade'))
    const t = gmGot.find(([ch]) => ch === 'live:trade')[1]
    assert.equal(t.character, 'mira'); assert.equal(t.action, 'buy'); assert.equal(typeof t.id, 'number')
    assert.equal(gm.answerTrade(t.id, { ok: true, note: 'Mira bought a Sword' }), true)
    assert.deepEqual(await asked, { ok: true, note: 'Mira bought a Sword' })
    assert.equal(gm.answerTrade(t.id, { ok: true, note: 'again' }), false, 'answered once only')

    // a refusal travels the same way
    const refused = player.trade(JSON.stringify({ world: 'player-world', character: 'mira', action: 'buy', at: 0, item: 'sword' }))
    await until('the second trade', () => gmGot.filter(([ch]) => ch === 'live:trade').length === 2)
    gm.answerTrade(gmGot.filter(([ch]) => ch === 'live:trade')[1][1].id, { error: 'Sold out' })
    assert.deepEqual(await refused, { error: 'Sold out' })

    // not a trade: refused before the GM's window hears of it
    assert.deepEqual(await player.trade(JSON.stringify({ world: 'player-world', action: 'steal' })), { error: 'Not a trade.' })
    assert.equal(gmGot.filter(([ch]) => ch === 'live:trade').length, 2)

    // the board taken down: players hear null, and trades are refused
    gm.setBoard(null)
    await until('the board taken down', () => playerGot.filter(([ch]) => ch === 'live:board').length === 3)
    assert.equal(playerGot.filter(([ch]) => ch === 'live:board')[2][1], 'null')
    assert.deepEqual(await player.trade(JSON.stringify({ world: 'player-world', character: 'mira', action: 'buy', at: 0, item: 'sword' })), { error: 'The board is empty.' })

    // a trade still waiting when the GM stops hosting gets an answer
    gm.setBoard(JSON.stringify(shop))
    const waiting = player.trade(JSON.stringify({ world: 'player-world', character: 'mira', action: 'sell', line: 'l1', item: 'sword' }))
    await until('the third trade', () => gmGot.filter(([ch]) => ch === 'live:trade').length === 3)
    gm.stopHost()
    assert.deepEqual(await waiting, { error: 'The GM stopped hosting.' })
    console.log('live board: ok')
  } finally {
    gm.stopAll(); player.stopAll()
    fs.rmSync(dir, { recursive: true, force: true })
  }
  // the player's stream keeps retrying in the background: done here
  process.exit(0)
})().catch(e => { console.error(e); process.exit(1) })
