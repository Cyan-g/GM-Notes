// Music links: what counts as a link, a Watch2Gether room's id in its link, and the calls GM Notes makes to a room
// (shared/w2g.js, against a stand-in).
import assert from 'node:assert/strict'
import { cleanLink, linkName, musicAsWords, musicAt, musicIn, musicMark } from '../src/world/musicLinks.ts'
import { cells } from '../src/text/textTables.ts'
import { createW2g, roomId } from '../shared/w2g.js'

assert.equal(cleanLink(' https://www.youtube.com/watch?v=abc '), 'https://www.youtube.com/watch?v=abc')
assert.equal(cleanLink('youtu.be/abc'), 'https://youtu.be/abc')
for (const bad of ['', 'tavern music', 'tavern', 'javascript:alert(1)', 'file:///c:/a.mp3']) assert.equal(cleanLink(bad), null, bad)
assert.equal(linkName({ url: 'https://www.youtube.com/watch?v=abc' }), 'youtube.com/watch?v=abc')
assert.equal(linkName({ url: 'https://youtu.be/abc', name: 'Tavern' }), 'Tavern')
console.log('ok   links and their names')

// ++address|name++ in a text
const at = s => musicAt(s, s.indexOf('++'))?.link ?? null
assert.deepEqual(at('Play ++https://youtu.be/abc|The tavern++ now'), { url: 'https://youtu.be/abc', name: 'The tavern' })
assert.deepEqual(at('++youtu.be/abc++'), { url: 'https://youtu.be/abc' })
assert.deepEqual(at('| ++https://youtu.be/abc\\|Tavern++ |'), { url: 'https://youtu.be/abc', name: 'Tavern' })
assert.equal(musicAt('++https://youtu.be/abc|Tavern++ x', 0).length, 31)
for (const no of ['C++ and D++', 'a ++bold++ word', '++https://youtu.be/abc', '++javascript:alert(1)++', '++https://youtu.be/a\nb++']) assert.equal(at(no), null, no)
const odd = { url: 'https://x.example/a++b|c', name: 'A | B ++ C' }
assert.deepEqual(at(musicMark(odd)), { url: 'https://x.example/a%2B%2Bb%7Cc', name: 'A / B + C' })
assert.equal(musicAsWords('C++, ++https://youtu.be/abc|Tavern++ and ++https://youtu.be/d++'), 'C++, Tavern and youtu.be/d')
assert.deepEqual(cells('| 1 | ++https://youtu.be/abc\\|Tavern++ | C++ |'), ['1', '++https://youtu.be/abc|Tavern++', 'C++'])
const ent = (updated, body, music) => ({ updated, body, fields: music ? { music } : {} })
assert.deepEqual(musicIn([ent('1', '++https://youtu.be/a|Old++'), ent('2', '', [{ url: 'https://youtu.be/a' }, { url: 'https://youtu.be/b', name: 'B' }])]),
  [{ url: 'https://youtu.be/a', name: 'Old' }, { url: 'https://youtu.be/b', name: 'B' }])
console.log('ok   music links in a text')

for (const x of ['https://w2g.tv/rooms/abc123xyz', 'https://w2g.tv/en/room/?room_id=abc123xyz', 'https://w2g.tv/?r=abc123xyz', 'w2g.tv/rooms/abc123xyz', 'abc123xyz']) assert.equal(roomId(x), 'abc123xyz', x)
for (const x of ['', 'https://evil.example/rooms/abc123xyz', 'https://notw2g.tv/rooms/abc123xyz', 'https://w2g.tv/']) assert.equal(roomId(x), null, x)
console.log('ok   the room in its link')

let kept = {}, calls = [], answer = { status: 200, data: { streamkey: 'newroom1' } }
const w = createW2g({ load: () => kept, save: c => { kept = c }, post: async (url, body) => { calls.push([url.replace('https://api.w2g.tv', ''), body]); return answer } })
const url = 'https://youtu.be/abc'
assert.deepEqual(w.status(), { key: false, room: '' })
await assert.rejects(w.play({ url }), /No Watch2Gether key/)
assert.equal(calls.length, 0)
assert.deepEqual(await w.set({ key: ' k1 ' }), { key: true, room: '' }) // the key itself never comes back
assert.deepEqual(await w.play({ url }), { key: true, room: 'https://w2g.tv/rooms/newroom1', made: true })
assert.deepEqual(calls.pop(), ['/rooms/create.json', { w2g_api_key: 'k1', share: url }])
await w.set({ room: 'https://w2g.tv/rooms/myroom12' })
assert.equal((await w.play({ url })).made, false)
assert.deepEqual(calls.pop(), ['/rooms/myroom12/sync_update', { w2g_api_key: 'k1', item_url: url }])
await w.play({ url, title: 'Tavern', queue: true })
assert.deepEqual(calls.pop(), ['/rooms/myroom12/playlists/current/playlist_items/sync_update', { w2g_api_key: 'k1', add_items: [{ url, title: 'Tavern' }] }])
await assert.rejects(w.set({ room: 'https://example.com' }), /room's link/)
assert.equal(kept.room, 'myroom12')
answer = { status: 404, data: null }; await assert.rejects(w.play({ url }), /doesn't know this room/)
answer = { status: 403, data: null }; await assert.rejects(w.play({ url }), /refused/)
assert.deepEqual(await w.set({ key: '' }), { key: false, room: 'https://w2g.tv/rooms/myroom12' })
console.log('ok   playing, queueing, a new room, refusals')
