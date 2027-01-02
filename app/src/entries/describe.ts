// One-line descriptions and short excerpts of entries, for headers, previews and search.
import { musicAsWords } from '../world/musicLinks'
import { usesTiers } from '../rules/rules'
import { classLabel } from '../character/classRules'
import type { Entry, WorldDate } from '../model/types'
import { creatureTypeOf, statsOf } from '../combat/encounter'
import { TYPES, byKey } from '../model/schema'
import { fieldLabel, formatDate, get, playerMode } from '../data/store'
import { classText, totalLevel } from '../model/classes'
import { abilityBonusText } from '../character/abilityBonus'
import { ageText } from '../world/npc'
import { stripSecrets, textWithLog } from '../model/text'
import { focusText } from '../items/items'

const name = (id: unknown) => get(id as string)?.name
/** A choice field's value as its option's label (see model/lists.ts). */
const L = (e: Entry, key: string) => fieldLabel(TYPES[e.type].fields.find(x => x.key === key), byKey(e.fields)[key]) || undefined
/** The parts that say something, joined; a part is often `count && text`, so a bare 0 is left out too (no "0 · male"). */
const join = (...parts: unknown[]) => parts.filter(p => p != null && p !== '' && p !== false && p !== 0).join(' · ')

/** `parent: false` leaves out where the entry sits (the entry page shows that in its breadcrumbs). */
export function describe(e: Entry, { parent = true } = {}): string {
  const f = e.fields
  switch (e.type) {
    case 'npc': {
      // another player's character in a player's world (sync.ts): its party and who plays it first
      const b = byKey(f), party = ((b.partyOf as string[] | undefined) ?? []).map(name).filter(Boolean)
      return join(party.length > 0 && `Party · ${party.join(', ')}`, b.playedBy && `played by ${b.playedBy}`, f.occupation, name(f.race), f.gender, ageText(e))
    }
    case 'pc': return join(f.sheet?.title, classText(e, id => name(id)) || `level ${totalLevel(e)}`, f.player && `played by ${f.player}`)
    case 'organization': return join(L(e, 'orgType'), parent && f.parent && `part of ${name(f.parent)}`, f.seat && `seat: ${name(f.seat)}`)
    case 'place': return join(L(e, 'placeType'), parent && f.parent && `in ${name(f.parent)}`)
    case 'item': return join([L(e, 'rarity'), f.magical && !f.rarity ? 'magical' : '', f.subtype || L(e, 'kind')].filter(Boolean).join(' '), focusText(e).toLowerCase(), f.attunement && 'requires attunement')
    case 'spell': return f.level === 'Cantrip' ? join(`${L(e, 'school') ?? ''} cantrip`.trim()) : join(f.level ? `${usesTiers(e) ? 'Tier' : 'Level'} ${f.level} ${String(L(e, 'school') ?? '')}`.trim() : L(e, 'school'))
    case 'creature': {
      const sb = statsOf(e)
      return join([sb?.size, creatureTypeOf(e)].filter(Boolean).join(' '), sb?.cr && `CR ${sb.cr}`, sb?.level != null && `level ${sb.level}`)
    }
    case 'deity': return join(L(e, 'rank'), f.epithet, f.alignment)
    case 'feat': return join(L(e, 'category'), f.level && `level ${f.level}+`, name(f.source) && `from ${name(f.source)}`)
    case 'class': case 'subclass': {
      const n = (f.speciesTraits as unknown[] | undefined)?.length
      return join(e.type === 'subclass' && e.fields.class && `${classLabel(e)} subclass`, n && `${n} feature${n === 1 ? '' : 's'}`)
    }
    case 'background': return join(f.originFeat && name(f.originFeat), (f.skillProfs as string[] | undefined)?.join(', '))
    case 'race': return join(f.parent ? `subrace of ${name(f.parent)}` : '', [L(e, 'size'), ...((f.otherSizes as string[] | undefined) ?? [])].filter(Boolean).join(' or '), (f.speeds as { walk?: number } | undefined)?.walk && `speed ${(f.speeds as { walk: number }).walk} ft`, abilityBonusText(f.abilityIncrease))
    case 'event': return join(formatDate(f.date as WorldDate), L(e, 'category'))
    case 'session': return join(name(f.campaign), f.number != null && `session ${f.number}`, formatDate(f.date as WorldDate))
    case 'campaign': return join(L(e, 'status'))
    case 'writing': return join(L(e, 'writingType'), f.author && `by ${name(f.author)}`, formatDate(f.date as WorldDate))
    default: return join(f.category)
  }
}

/** A plain-text taste of the entry: its short description, or the first paragraph of its text. */
export function excerpt(e: Entry, max = 260): string {
  const f = e.fields
  const own = f.summary ?? f.effect
  if (own) return cut(own, max)
  const para = stripSecrets(textWithLog(e, playerMode.value))
    .replace(/^#{1,6}\s.*$/gm, '')
    .split(/\n\s*\n/)
    .map(p => p.trim())
    .find(p => p && !/^(#|\||!\[|>|```|-{3,})/.test(p))
  if (!para) return ''
  const plain = musicAsWords(para)
    .replace(/\[\[([^\]|]+)(?:\\?\|([^\]]*))?\]\]/g, (_, id, label) => label || get(id)?.name || id)
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_`~]/g, '')
    .replace(/\s+/g, ' ')
  return cut(plain, max)
}
const cut = (s: string, max: number) => (s.length > max ? s.slice(0, max).replace(/\s+\S*$/, '') + '…' : s)

/** Another player's character, as a player sees it: the GM shares it as an NPC with its campaigns and player
 * (partySync.ts partyNpc), but it's a player character, not an NPC. */
export const isPartyMember = (e: Entry) => e.type === 'npc' && (!!(e.fields as Record<string, unknown>).playedBy || !!((e.fields as Record<string, unknown>).partyOf as unknown[] | undefined)?.length)
export const typeLabel = (e: Entry) => (isPartyMember(e) ? 'Player character' : TYPES[e.type].label)
