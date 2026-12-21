// The world's ruleset: rules that can be switched on and off or work one way or another, kept as presets in the
// world (meta.rules). Every character plays by one preset, stored by its id on the sheet (`sheet.rules`) and fixed
// when it's made; a change to that preset reaches every character on it. The world's default preset (`active`) is
// what a new character starts with and what counts where no character is involved. The rest of the app asks
// `rule(id, who)`, `who` being the character (or a preset; none: the default). A world without presets plays by the
// defaults (the "5e" preset is made the first time something changes). The currency belongs to the world, not a preset.
import { setSpeciesWord } from '../model/schema'
import { computed, ref } from 'vue'
import { db, state, touch } from '../data/store'
import type { CharacterSheet, Entry } from '../model/types'
import { profBonus } from '../model/dnd'
import { STANDARD_CURRENCY, cleanCurrency, formatCoins, mainWorth, type Currency } from './money'
export { withoutCoin } from './money'

export interface RuleOption { id: string; label: string; text?: string }
export interface RuleDef {
  id: string
  /** What it's about, for grouping on the page ("Equipment", "Advancement"). */
  group: string
  label: string
  /** What the rule does, in a sentence or two. */
  text: string
  options: RuleOption[]
  /** The option of the Standard preset. */
  default: string
  /** More words to find it by. */
  keywords?: string
  /** A number instead of options (the point buy budget, the level cap): its range, and what it counts. */
  number?: { min: number; max: number; unit?: string }
  /** The currency editor instead of options (its value is the currency as JSON; money.ts). */
  currency?: true
  /** A text instead of options (a word the preset uses, its alignments): empty is the default. */
  textInput?: { placeholder: string }
}
export interface RulePreset { id: string; name: string; values: Record<string, string> }
/** `active`: the default preset (new characters, and wherever no character is involved). */
export interface RulesMeta { presets: RulePreset[]; active: string }
/** Who the rules are asked for: a character or its sheet (its preset), a preset, or nobody (the world's default). */
export type RulesFor = Entry | CharacterSheet | RulePreset | null | undefined

/** The rules there are, in page order. More follow as the app learns them. */
export const RULES: RuleDef[] = [
  {
    id: 'carryingCapacity', group: 'Equipment', label: 'Carrying capacity',
    text: 'Whether what a character carries is weighed against their Strength. The Inventory shows the total either way.',
    options: [
      { id: 'off', label: 'Not tracked', text: 'Weight is shown, nothing is checked.' },
      { id: 'capacity', label: 'Capacity', text: 'Up to Strength × 15 lb (× 30 for Large, × 7.5 for Tiny); more than that is flagged.' },
      { id: 'encumbrance', label: 'Encumbrance (variant)', text: 'Over Strength × 5 lb: −10 ft speed. Over Strength × 10 lb: −20 ft speed and disadvantage on ability checks, attack rolls and Strength, Dexterity and Constitution saves.' },
      { id: 'slots', label: 'Inventory slots', text: 'Items take slots instead of weight: 1 each, an item under a pound its weight (20 arrows share a slot), unless its page says otherwise; each stack rounds up on its own. As many slots as the Strength score, at least 10; more than that is flagged.' },
    ],
    default: 'off', keywords: 'weight encumbered load heavy slots gear shadowdark',
  },
  {
    id: 'coinWeight', group: 'Equipment', label: 'Coin weight',
    text: 'Whether the coins in a purse count toward what a character carries.',
    options: [
      { id: 'off', label: 'Weightless', text: 'Coins weigh nothing.' },
      { id: 'on', label: '50 coins to the pound', text: 'Every 50 coins weigh 1 lb (with inventory slots: every 100 coins after the first 100 take a slot).' },
    ],
    default: 'off', keywords: 'money gold coins weight purse',
  },
  {
    id: 'currency', group: 'Equipment', label: 'Currency',
    text: 'The coins of the world, from the smallest up, and what each is worth in the one below it. Amounts are kept as a number of the smallest coin and shown broken into coins; the main coin is what the rules count in (crafting, prices by rarity) and what a number without a coin means.',
    options: [], currency: true,
    default: '', keywords: 'money coins currency gold silver copper electrum platinum gp sp cp ep pp exchange',
  },
  {
    id: 'gearSlots', group: 'Equipment', label: 'Gear slots',
    text: 'Whether what a character wears and wields is limited by slot: two hands (a Two-Handed weapon takes both), body armor, head, cloak, hands and feet. Rings, amulets and other accessories are never limited.',
    options: [
      { id: 'off', label: 'Not limited', text: 'Anything can be equipped, as much as the player likes.' },
      { id: 'on', label: 'Gear slots', text: 'One item per slot. Weapons go in either hand, armor by its Slot (or its armor type); a shield in the off hand.' },
    ],
    default: 'off', keywords: 'equipment equip slots hands armor worn wield paper doll body',
  },
  {
    id: 'wornWeight', group: 'Equipment', label: 'Worn gear weight',
    text: 'Whether what sits in a gear slot counts toward the weight carried, or the inventory slots. Only matters with gear slots.',
    options: [
      { id: 'counts', label: 'Counts', text: 'Worn and wielded gear weighs what it weighs.' },
      { id: 'free', label: 'Doesn’t count', text: 'Items in gear slots don’t count toward weight or inventory slots; other gear (rings, accessories) still does.' },
    ],
    default: 'counts', keywords: 'weight worn armor encumbrance slots carrying capacity',
  },
  {
    id: 'attunementSlots', group: 'Equipment', label: 'Attunement slots',
    text: 'How many magic items a character can be attuned to at once. 0: no attunement (items that ask for it just work).',
    options: [], number: { min: 0, max: 10, unit: 'items' },
    default: '3', keywords: 'attune attunement magic items limit',
  },
  {
    id: 'craftingPace', group: 'Equipment', label: 'Crafting time',
    text: 'How long making an item takes on the Workbench, from what it is worth.',
    options: [
      { id: 'value', label: 'By value', text: 'Time from its value, counted straight through (brewing, distilling).' },
      { id: '2024', label: 'A day per 10 GP (2024)', text: 'One day of 8 hours of work for every 10 GP of its price.' },
      { id: 'workweek', label: 'A workweek per 50 GP', text: 'One workweek (5 days of 8 hours) for every 50 GP of its price.' },
    ],
    default: 'value', keywords: 'crafting workbench brewing time days downtime',
  },
  {
    id: 'experience', group: 'Advancement', label: 'Experience points',
    text: 'How characters level up: when the GM says so, or by experience points from encounters.',
    options: [
      { id: 'milestone', label: 'Milestones', text: 'No experience points; characters level up at story milestones.' },
      { id: 'xp', label: 'Experience points', text: 'Characters have XP on their sheet, with what the next level needs.' },
      { id: 'level10', label: 'Level × 10, back to 0 (Shadowdark)', text: 'The next level takes 10 XP per level the character has now (30 XP at level 3); a level-up starts the count over at 0.' },
    ],
    default: 'milestone', keywords: 'xp level up advancement',
  },
  {
    id: 'levelCap', group: 'Advancement', label: 'Highest level',
    text: 'The level characters stop at: lower for a low-level campaign (6 for an "E6" game).',
    options: [], number: { min: 1, max: 20, unit: 'level' },
    default: '20', keywords: 'level cap maximum e6 limit',
  },
  {
    id: 'feats', group: 'Advancement', label: 'Feats',
    text: 'What a character takes at the levels that give a feat (4, 8, 12, 16 and 19 for most classes).',
    options: [
      { id: 'feats', label: 'Feat or Ability Score Improvement', text: 'Any feat they qualify for; Ability Score Improvement is one of them.' },
      { id: 'asi', label: 'Ability Score Improvement only', text: 'No other feats: +2 to one score or +1 to two.' },
      { id: 'none', label: 'No feats', text: 'Levels give no feat or Ability Score Improvement, and feats can\'t be added on the sheet (Shadowdark: talents instead).' },
    ],
    default: 'feats', keywords: 'feat asi ability score improvement optional',
  },
  {
    id: 'hpLevel', group: 'Advancement', label: 'Hit points per level',
    text: 'What a new level adds to the hit point maximum (plus the Constitution modifier), in the creator and the level-up.',
    options: [
      { id: 'choice', label: 'Average or rolled', text: "The player takes the die's average or rolls it, each level." },
      { id: 'average', label: 'Always the average', text: "The die's average, no rolling." },
      { id: 'rolled', label: 'Always rolled', text: 'The player rolls the die each level and types what it shows.' },
      { id: 'max', label: 'Always the maximum', text: "The die's highest number (a generous house rule)." },
    ],
    default: 'choice', keywords: 'hp hit points hit die roll average level up',
  },
  {
    id: 'hpFirst', group: 'Advancement', label: 'Hit points at level 1',
    text: 'What the first level gives (plus the Constitution modifier).',
    options: [
      { id: 'max', label: "The die's maximum", text: 'A d8 class starts with 8.' },
      { id: 'rolled', label: 'Rolled', text: 'The die is rolled at level 1 too.' },
    ],
    default: 'max', keywords: 'hp hit points first level start',
  },
  {
    id: 'hpCon', group: 'Advancement', label: 'Constitution in hit points',
    text: 'Which levels add the Constitution modifier to the hit points.',
    options: [
      { id: 'every', label: 'Every level (5e)', text: 'Each level adds its Hit Die and the CON modifier; a higher CON raises every level.' },
      { id: 'first', label: 'Level 1 only (Shadowdark)', text: 'Level 1 adds the CON modifier; each level after adds the die alone.' },
    ],
    default: 'every', keywords: 'hp hit points constitution con level up shadowdark',
  },
  {
    id: 'halfCasterStart', group: 'Advancement', label: "Half casters' first spell slots",
    text: 'When Paladins and Rangers (and other half casters) get their first spell slots.',
    options: [
      { id: '2024', label: 'At level 1 (2024)', text: 'Their class level halved, rounded up, from level 1; in a multiclass too.' },
      { id: '2014', label: 'At level 2 (2014)', text: 'From level 2, their level halved and rounded up; in a multiclass, rounded down.' },
    ],
    default: '2024', keywords: 'paladin ranger spell slots half caster multiclass',
  },
  // Where a new character's ability score increase can come from: the creator offers the ones switched on, and the
  // player takes one of them.
  {
    id: 'bonusBackground', group: 'Character creation', label: 'Ability increase: the background’s (2024)',
    text: 'Whether the creator offers the background’s ability score increase (+2 and +1, or +1 to three, among its abilities).',
    options: [{ id: 'on', label: 'Offered' }, { id: 'off', label: 'Not offered' }],
    default: 'on', keywords: 'asi ability scores background creation bonus',
  },
  {
    id: 'bonusSpecies', group: 'Character creation', label: 'Ability increase: the species’ with its subrace’s (2014)',
    text: 'Whether the creator offers the species’ ability score increase, with the subrace’s added to it (a Mountain Dwarf: the Dwarf’s +2 Con and its own +2 Str).',
    options: [{ id: 'on', label: 'Offered' }, { id: 'off', label: 'Not offered' }],
    default: 'on', keywords: 'asi ability scores race species subrace creation bonus',
  },
  {
    id: 'bonusSubrace', group: 'Character creation', label: 'Ability increase: the subrace’s alone',
    text: 'Whether the creator offers just the subrace’s own ability score increase, without the main species’ (a species without subraces: its own).',
    options: [{ id: 'on', label: 'Offered' }, { id: 'off', label: 'Not offered' }],
    default: 'off', keywords: 'asi ability scores race species subrace creation bonus',
  },
  {
    id: 'startingGear', group: 'Character creation', label: 'Starting gear',
    text: 'What a new character starts with, in the creator’s Equipment step.',
    options: [
      { id: 'kits', label: 'Class and background kits (5e)', text: 'The class’s starting equipment (one of its options) and the background’s items or gold.' },
      { id: 'gold', label: 'Rolled gold (Shadowdark)', text: '2d6 × 5 gp to buy gear with; the Crawling Kit (the world’s item of that name, with its contents) can be taken in one click.' },
    ],
    default: 'kits', keywords: 'starting gear equipment gold kit crawling shadowdark creation',
  },
  {
    id: 'originFeat', group: 'Character creation', label: 'Origin feat',
    text: 'Where a new character’s Origin feat comes from. Its choices (Magic Initiate’s spell list and spells) are made in the creator’s Feats step either way.',
    options: [
      { id: 'background', label: 'The background’s (2024)', text: 'Each background gives its own Origin feat.' },
      { id: 'any', label: 'Any Origin feat', text: 'The player picks any Origin feat in the Feats step; the background’s is picked to start with, and the background no longer gives it.' },
      { id: 'none', label: 'No Origin feat', text: 'New characters start without one, whatever their background says.' },
    ],
    default: 'background', keywords: 'origin feat background magic initiate creation',
  },
  {
    id: 'bonusCustom', group: 'Character creation', label: 'Ability increase: typed in',
    text: 'Whether the player may type the bonus for each score themselves.',
    options: [{ id: 'on', label: 'Offered' }, { id: 'off', label: 'Not offered' }],
    default: 'on', keywords: 'asi ability scores custom creation bonus',
  },
  {
    id: 'scoreArray', group: 'Character creation', label: 'Ability scores: standard array',
    text: 'Whether the creator offers the standard array (15, 14, 13, 12, 10, 8).',
    options: [{ id: 'on', label: 'Offered' }, { id: 'off', label: 'Not offered' }],
    default: 'on', keywords: 'ability scores method array',
  },
  {
    id: 'scorePointBuy', group: 'Character creation', label: 'Ability scores: point buy',
    text: 'Whether the creator offers point buy.',
    options: [{ id: 'on', label: 'Offered' }, { id: 'off', label: 'Not offered' }],
    default: 'on', keywords: 'ability scores method point buy',
  },
  {
    id: 'scoreTyped', group: 'Character creation', label: 'Ability scores: rolled or typed in',
    text: 'Whether the creator offers scores typed in (rolled at the table, or agreed). If no method is offered, this one is.',
    options: [{ id: 'on', label: 'Offered' }, { id: 'off', label: 'Not offered' }],
    default: 'on', keywords: 'ability scores method roll 4d6 typed',
  },
  {
    id: 'scoreRoll', group: 'Character creation', label: 'Ability scores: how they’re rolled',
    text: 'What the creator says about rolling scores at the table (typed in). Each score is 3 to 18 either way.',
    options: [
      { id: '4d6', label: '4d6, drop the lowest (5e)', text: 'Six times 4d6, dropping the lowest die of each; placed as the player likes.' },
      { id: '3d6', label: '3d6 in order (Shadowdark)', text: '3d6 for each score, in order: STR, DEX, CON, INT, WIS, CHA.' },
    ],
    default: '4d6', keywords: 'ability scores roll 3d6 4d6 order shadowdark',
  },
  {
    id: 'pointBuy', group: 'Character creation', label: 'Point buy: points',
    text: 'How many points point buy gives to spend.',
    options: [], number: { min: 0, max: 60, unit: 'points' },
    default: '27', keywords: 'point buy budget points',
  },
  {
    id: 'pointBuyMax', group: 'Character creation', label: 'Point buy: highest score',
    text: 'The highest score point buy can reach (before any bonus). Each step past 15 costs 2 points.',
    options: [
      { id: '15', label: '15', text: '15 costs 9 points.' },
      { id: '16', label: '16', text: '16 costs 11 points.' },
      { id: '17', label: '17', text: '17 costs 13 points.' },
    ],
    default: '15', keywords: 'point buy maximum highest score',
  },
  {
    id: 'multiclassing', group: 'Advancement', label: 'Multiclassing',
    text: 'Whether a character can take a level in another class when they level up.',
    options: [
      { id: 'on', label: 'Allowed, with prerequisites', text: 'A new class needs 13 in its main score and in those of the classes the character has (the GM can still allow it).' },
      { id: 'free', label: 'Allowed, no prerequisites', text: 'Any class can be taken, whatever the scores.' },
      { id: 'off', label: 'Not allowed', text: 'Characters level up in the class they have.' },
    ],
    default: 'on', keywords: 'multiclass class level up prerequisites',
  },
  {
    id: 'exhaustion', group: 'Conditions', label: 'Exhaustion',
    text: 'What each level of exhaustion does to a character, counted on their sheet.',
    options: [
      { id: '2024', label: 'Levels lower rolls (2024)', text: 'Each level: −2 to D20 tests and −5 ft speed. Level 6 is death. A long rest removes one level.' },
      { id: '2014', label: 'Effects by level (2014)', text: '1: disadvantage on ability checks. 2: speed halved. 3: disadvantage on attack rolls and saves. 4: hit point maximum halved. 5: speed 0. 6: death.' },
      { id: 'off', label: 'Not used', text: 'No exhaustion: it isn\'t offered as a condition.' },
    ],
    default: '2024', keywords: 'tired condition levels',
  },
  {
    id: 'hitDiceLongRest', group: 'Resting', label: 'Hit Dice on a long rest',
    text: 'How many spent Hit Dice a long rest gives back.',
    options: [
      { id: 'all', label: 'All of them (2024)', text: 'Every spent Hit Die comes back.' },
      { id: 'half', label: 'Half the level (2014)', text: 'Up to half the character’s level in Hit Dice (at least one) comes back.' },
    ],
    default: 'all', keywords: 'rest hit dice healing recovery',
  },
  {
    id: 'inspiration', group: 'Play', label: 'Heroic Inspiration',
    text: 'Whether characters can have inspiration (a star on their sheet the GM hands out), and what spending it does.',
    options: [
      { id: 'heroic', label: 'Heroic Inspiration (2024)', text: 'Spend it to reroll any one die right after rolling it, and use the new roll. A character has it or not; gaining it again, they can give it to a character who lacks it.' },
      { id: 'classic', label: 'Inspiration (2014)', text: 'Spend it for advantage on one attack roll, saving throw or ability check.' },
      { id: 'luck', label: 'Luck tokens (Shadowdark)', text: 'A count of tokens on the sheet the GM hands out; spend one to reroll any roll you just made.' },
      { id: 'off', label: 'Not used', text: 'No inspiration: the star leaves the sheet.' },
    ],
    default: 'heroic', keywords: 'inspiration heroic reroll advantage reward star luck token shadowdark',
  },
  {
    id: 'luckMax', group: 'Play', label: 'Luck tokens at a time',
    text: 'With luck tokens: how many a player can hold. More is said on the sheet, not stopped.',
    options: [
      { id: 'one', label: 'One (Shadowdark)', text: 'A player holds one luck token at a time.' },
      { id: 'any', label: 'No limit (pulp)', text: 'Any number (Shadowdark\u2019s pulp mode).' },
    ],
    default: 'one', keywords: 'luck tokens limit pulp shadowdark',
  },
  {
    id: 'untrainedShield', group: 'Equipment', label: 'Shield without training',
    text: 'What a Shield does for a character who lacks training with it.',
    options: [
      { id: '2024', label: 'No AC from it (2024)', text: 'The Shield adds nothing to Armor Class without training.' },
      { id: '2014', label: 'AC, with drawbacks (2014)', text: 'The Shield adds its AC, but the character has disadvantage on Strength and Dexterity rolls and can’t cast spells.' },
    ],
    default: '2024', keywords: 'shield armor class ac proficiency untrained',
  },
  {
    id: 'armorStrength', group: 'Equipment', label: 'Armor Strength requirements',
    text: 'Whether an armor’s Strength requirement counts (5e: Chain Mail STR 13, Plate STR 15). Shadowdark armor asks for none.',
    options: [
      { id: 'on', label: 'They count', text: 'The sheet says when the Strength is too low, and heavy armor worn without it costs 10 ft of speed.' },
      { id: 'off', label: 'None', text: 'Armor asks for no Strength score (Shadowdark).' },
    ],
    default: 'on', keywords: 'armor strength requirement heavy speed str shadowdark',
  },
  {
    id: 'rests', group: 'Resting', label: 'Kinds of rest',
    text: 'Two kinds of rest with Hit Dice (5e), or one (Shadowdark).',
    options: [
      { id: 'two', label: 'Short and long rests', text: 'A short rest and a long rest; Hit Dice are spent on a short rest.' },
      { id: 'one', label: 'One rest (Shadowdark)', text: 'A rest is a night\u2019s sleep (8 hours) and a ration: all hit points, stat damage and everything that recharges on a rest come back. No Hit Dice, no short rest.' },
    ],
    default: 'two', keywords: 'rest short long hit dice one shadowdark ration',
  },
  {
    id: 'restLength', group: 'Resting', label: 'Rest lengths',
    text: 'How long a short and a long rest take.',
    options: [
      { id: 'standard', label: 'Standard', text: 'A short rest is 1 hour, a long rest 8 hours.' },
      { id: 'gritty', label: 'Gritty realism (variant)', text: 'A short rest is 8 hours, a long rest 7 days.' },
      { id: 'heroic', label: 'Epic heroism (variant)', text: 'A short rest is 5 minutes, a long rest 1 hour.' },
    ],
    default: 'standard', keywords: 'rest short long gritty heroic time',
  },
  {
    id: 'rations', group: 'Resting', label: 'Rations on a long rest',
    text: 'Whether the rest screen reminds to eat a ration on a long rest (Shadowdark: a rest needs one), with a button that takes one from the inventory.',
    options: [
      { id: 'off', label: 'Not tracked', text: 'No reminder.' },
      { id: 'on', label: 'Eat a ration', text: 'The long rest screen asks for a ration and takes one on request.' },
    ],
    default: 'off', keywords: 'rations food rest long shadowdark supplies',
  },
  {
    id: 'longRestHp', group: 'Resting', label: 'Hit points on a long rest',
    text: 'What a long rest does for hit points.',
    options: [
      { id: 'all', label: 'All of them', text: 'The character wakes with full hit points.' },
      { id: 'none', label: 'None: spend Hit Dice (variant)', text: 'No hit points come back by themselves; the character spends Hit Dice, as on a short rest.' },
    ],
    default: 'all', keywords: 'rest long hp hit points healing slow natural',
  },
  {
    id: 'crits', group: 'Combat', label: 'Critical hits',
    text: 'The damage of a critical hit, shown with each attack.',
    options: [
      { id: 'double', label: 'Double the dice', text: "Roll the attack's damage dice twice, then add the modifiers." },
      { id: 'max', label: 'Maximum plus a roll (house rule)', text: "The dice's highest total, plus one normal roll of them, plus the modifiers." },
    ],
    default: 'double', keywords: 'critical hit crit damage 20',
  },
  {
    id: 'initiative', group: 'Combat', label: 'Initiative',
    text: 'Who rolls initiative when a fight starts on the tracker.',
    options: [
      { id: 'each', label: 'Each creature', text: 'Every character and monster rolls its own.' },
      { id: 'kind', label: 'Each kind of monster', text: 'Characters roll their own; monsters of the same kind share one roll.' },
      { id: 'side', label: 'Each side (variant)', text: 'The party shares one roll and the enemies another.' },
    ],
    default: 'each', keywords: 'initiative combat tracker order side group',
  },
  {
    id: 'monsterInitiative', group: 'Combat', label: "Monsters' initiative",
    text: "Who rolls for the monsters on the tracker: the GM at the table, or the app (Roll for monsters).",
    options: [
      { id: 'typed', label: 'Typed by the GM', text: 'The GM rolls for their monsters and types the numbers in, as for the characters.' },
      { id: 'rolled', label: 'Rolled by the app', text: 'A Roll for monsters button fills in every monster still without one (by the Initiative rule above).' },
    ],
    default: 'typed', keywords: 'initiative roll monsters dice tracker',
  },
  {
    id: 'concentrationCap', group: 'Conditions', label: 'Concentration save DC',
    text: 'The Constitution save to keep concentrating after taking damage: DC 10 or half the damage, whichever is higher.',
    options: [
      { id: '2024', label: 'At most 30 (2024)', text: 'The DC is never higher than 30.' },
      { id: '2014', label: 'No limit (2014)', text: 'Half the damage, however high.' },
    ],
    default: '2024', keywords: 'concentration con save dc damage',
  },
  {
    id: 'spellLevels', group: 'Core', label: 'Spell levels',
    text: 'What a spell\'s level is called on sheets, cards and in the Spellbook for characters of this preset.',
    options: [
      { id: 'levels', label: 'Levels (Cantrip, 1st–9th)', text: '“3rd level”.' },
      { id: 'tiers', label: 'Tiers (Shadowdark)', text: '“Tier 3”: the same Level field, 1 to 5.' },
    ],
    default: 'levels', keywords: 'spell level tier shadowdark',
  },
  {
    id: 'death', group: 'Conditions', label: 'At 0 hit points',
    text: 'What a character at 0 HP does until healed.',
    options: [
      { id: 'saves', label: 'Death saving throws', text: 'Three successes: stable; three failures: dead.' },
      { id: 'timer', label: 'Dying timer (Shadowdark)', text: 'Dying for d4 + CON rounds (the player rolls; the tracker counts down); a natural 20 on a d20 on their turn brings them back with 1 HP; out of rounds: dead.' },
    ],
    default: 'saves', keywords: 'death saves dying timer 0 hp unconscious shadowdark',
  },
  {
    id: 'morale', group: 'Combat', label: 'Morale',
    text: 'Whether the tracker says when an enemy should check its morale.',
    options: [
      { id: 'off', label: 'Not tracked', text: '' },
      { id: 'on', label: 'Morale checks (Shadowdark)', text: 'When an enemy drops to half its HP, or half of a group of the same creature is down: “Morale check: DC 15 WIS”.' },
    ],
    default: 'off', keywords: 'morale flee rout shadowdark',
  },
  {
    id: 'distances', group: 'Core', label: 'Distances',
    text: 'How speeds read on the sheet: in feet, or with Shadowdark’s distances beside them (close: 5 ft, near: up to 30 ft, far: beyond).',
    options: [
      { id: 'feet', label: 'Feet', text: '“30 ft”.' },
      { id: 'bands', label: 'Close / near / far (Shadowdark)', text: '“30 ft (near)”.' },
    ],
    default: 'feet', keywords: 'distance range speed close near far feet shadowdark',
  },
  {
    id: 'statblocks', group: 'Combat', label: 'Stat block style',
    text: 'What an NPC’s or creature’s stat block for this preset holds (each preset has its own block).',
    options: [
      { id: '5e', label: '5e', text: 'Scores, saves, CR, actions.' },
      { id: 'short', label: 'Shadowdark', text: 'AC, HP, attacks, movement, modifiers, alignment, level.' },
    ],
    default: '5e', keywords: 'stat block monster creature npc shadowdark',
  },
  {
    id: 'proficiency', group: 'Core', label: 'Proficiency bonus',
    text: 'Whether being trained adds a bonus that grows with the level: to attacks, spell DCs, skills and saves.',
    options: [
      { id: 'on', label: 'Proficiency bonus', text: '+2 at level 1, up to +6 at level 17.' },
      { id: 'off', label: 'None (Shadowdark)', text: 'No bonus anywhere: rolls add the ability modifier (and what gear or talents give).' },
    ],
    default: 'on', keywords: 'proficiency bonus pb training shadowdark',
  },
  {
    id: 'skills', group: 'Core', label: 'Skills',
    text: 'Whether characters have skills (Athletics, Stealth…) to be trained or expert in.',
    options: [
      { id: '5e', label: 'The 18 skills', text: 'Each under its ability, with proficiency and expertise.' },
      { id: 'none', label: 'None (Shadowdark)', text: 'No skills: a check is a plain ability check (d20 + the modifier).' },
    ],
    default: '5e', keywords: 'skills checks athletics stealth perception shadowdark',
  },
  {
    id: 'saves', group: 'Core', label: 'Saving throws',
    text: 'Whether characters are proficient in some saving throws.',
    options: [
      { id: '5e', label: 'Proficient saves', text: 'The class picks two saves that get the proficiency bonus.' },
      { id: 'plain', label: 'Plain checks (Shadowdark)', text: 'No saving throws of their own: the GM asks for an ability check.' },
    ],
    default: '5e', keywords: 'saving throws saves proficiency shadowdark',
  },
  {
    id: 'weaponMastery', group: 'Combat', label: 'Weapon mastery',
    text: 'Whether weapons have mastery properties (Cleave, Sap, Vex…) that trained characters use.',
    options: [
      { id: 'on', label: 'Weapon mastery (2024)', text: 'Classes pick weapons whose mastery they use.' },
      { id: 'off', label: 'None', text: 'No mastery properties on the sheet or in level-up.' },
    ],
    default: 'on', keywords: 'weapon mastery cleave sap vex 2024',
  },
  {
    id: 'alignments', group: 'Character creation', label: 'Alignments',
    text: 'The alignments a character picks from, separated by commas. Empty: characters have no alignment on their sheet.',
    options: [], textInput: { placeholder: 'e.g. Lawful, Neutral, Chaotic' },
    default: '', keywords: 'alignment lawful neutral chaotic good evil shadowdark',
  },
  {
    id: 'termSpecies', group: 'Words', label: 'What “species” is called',
    text: 'The word the sheet, the character wizard and pickers use for a race entry.',
    options: [], textInput: { placeholder: 'Species (e.g. Ancestry)' },
    default: '', keywords: 'species race ancestry word name label shadowdark',
  },
  {
    id: 'termBackground', group: 'Words', label: 'What “background” is called',
    text: 'The word for a background entry.',
    options: [], textInput: { placeholder: 'Background' },
    default: '', keywords: 'background word name label',
  },
  {
    id: 'termFeat', group: 'Words', label: 'What “feat” is called',
    text: 'The word for a feat entry (e.g. Talent).',
    options: [], textInput: { placeholder: 'Feat (e.g. Talent)' },
    default: '', keywords: 'feat talent word name label shadowdark',
  },
  {
    id: 'termSubclass', group: 'Words', label: 'What “subclass” is called',
    text: 'The word for a subclass entry (e.g. Path, Archetype).',
    options: [], textInput: { placeholder: 'Subclass' },
    default: '', keywords: 'subclass archetype path word name label',
  },
]
export const ruleDef = (id: string) => RULES.find(r => r.id === id)

/** The id of the preset every world starts with ("5e"); other presets get random ids, kept through renames. */
export const STANDARD = 'standard'
/** The world's presets (the 5e one first if there are none stored yet). */
export const presets = computed<RulePreset[]>(() => state.db?.meta.rules?.presets ?? [{ id: STANDARD, name: '5e', values: {} }])
/** The world's default preset: what new characters start with, and the rules wherever no character is involved. */
export const activePreset = computed<RulePreset>(() => presets.value.find(p => p.id === state.db?.meta.rules?.active) ?? presets.value[0])
/** A character's preset id (none: it plays by the default). */
export const presetIdOf = (pc: Entry | undefined): string | undefined => (pc?.type === 'pc' ? pc.fields.sheet?.rules : undefined)
/** The preset the rules are asked for: the character's (the default if it has none, or one the world no longer has). */
export function presetFor(who?: RulesFor): RulePreset {
  if (!who) return activePreset.value
  if ('values' in who) return who
  const id = 'fields' in who ? presetIdOf(who) : who.rules
  return (id && presets.value.find(p => p.id === id)) || activePreset.value
}
/** The proficiency bonus at a level, for a character (none with the preset's "Proficiency bonus: none"). */
export const profFor = (level: number, who?: RulesFor) => (rule('proficiency', who) === 'off' ? 0 : profBonus(level))
/** What a character's preset calls a thing ("Ancestry" for species), in the case asked for; the app's word if it sets none. */
export const TERMS = { species: ['termSpecies', 'Species'], background: ['termBackground', 'Background'], feat: ['termFeat', 'Feat'], subclass: ['termSubclass', 'Subclass'] } as const
/** `form` 'a': lower case with its article ("a species", "an ancestry"). */
export function term(key: keyof typeof TERMS, who?: RulesFor, form: 'Title' | 'lower' | 'plural' | 'Plural' | 'a' = 'Title'): string {
  const [id, fallback] = TERMS[key]
  const w = rule(id, who).trim() || fallback
  if (form === 'a') return `${/^[aeiou]/i.test(w) ? 'an' : 'a'} ${w.toLowerCase()}`
  // "species" is its own plural
  const plural = (s: string) => (/species$/i.test(s) ? s : /[^aeiou]y$/i.test(s) ? `${s.slice(0, -1)}ies` : /(s|x|ch|sh)$/i.test(s) ? `${s}es` : `${s}s`)
  const t = form === 'plural' || form === 'Plural' ? plural(w) : w
  return form === 'lower' || form === 'plural' ? t.toLowerCase() : t.charAt(0).toUpperCase() + t.slice(1)
}
/** The word with 's, or ' after an s: "the species' traits", "the background's". */
export const termOf = (key: keyof typeof TERMS, who?: RulesFor, form: 'Title' | 'lower' = 'Title') => { const w = term(key, who, form); return /s$/i.test(w) ? `${w}'` : `${w}'s` }
// the race entries' type is named with the same word (model/schema.ts speciesWord)
setSpeciesWord(plural => term('species', undefined, plural ? 'Plural' : 'Title'))
/** Whether spells are counted in tiers for a character (or preset), or, for a spell entry, for the presets it's tagged
 * with (an untagged spell: the default preset's way). */
export function usesTiers(who?: RulesFor): boolean {
  if (who && 'fields' in who && who.type === 'spell') {
    const tags = who.fields.presets ?? []
    return tags.length ? tags.some(id => rule('spellLevels', presets.value.find(p => p.id === id)) === 'tiers') : rule('spellLevels') === 'tiers'
  }
  return rule('spellLevels', who) === 'tiers'
}
/** A distance in Shadowdark's words: close (5 ft), near (up to 30 ft), twice near (up to 60 ft), far (beyond). */
export const distanceBand = (ft: number) => (ft <= 5 ? 'close' : ft <= 30 ? 'near' : ft <= 60 ? 'near ×2' : 'far')
/** A preset without skills and saving throws (Shadowdark): the six abilities are only their modifiers, so a character's
 * page shows them in a small card above the attacks (AbilityCard.vue) instead of the sheet's big ability cards. */
export const abilitiesBeside = (who?: RulesFor) => rule('skills', who) === 'none' && rule('saves', who) === 'plain'
/** The alignments a character of a preset picks from (none: no alignment on the sheet). */
export const alignmentsFor = (who?: RulesFor) => rule('alignments', who).split(',').map(s => s.trim()).filter(Boolean)
/** Whether a rules entry (class, spell, ancestry…) is for a character's preset: tagged with it, or with none (every preset). */
export function fitsPreset(e: Entry | undefined, who?: RulesFor): boolean {
  const tags = e?.fields.presets
  return !Array.isArray(tags) || !tags.length || tags.includes(presetFor(who).id)
}
/** The preset a rules entry or feature is tagged for: its first tag the world has (none: undefined, the default). */
export const taggedPreset = (tags: string[] | undefined): RulePreset | undefined =>
  tags?.map(id => presets.value.find(p => p.id === id)).find((p): p is RulePreset => !!p)
/** Whether a trait (or feature) counts for a character's preset: tagged with it, or with none (every preset). */
export function traitFits(t: { presets?: string[] } | undefined, who?: RulesFor): boolean {
  const tags = t?.presets
  return !Array.isArray(tags) || !tags.length || tags.includes(presetFor(who).id)
}
/**
 * A list as a character (or preset) sees it: entries tagged for another preset left out, and an untagged entry giving
 * way to one of the same type and name made for this preset (the 5e Dwarf, for a Shadowdark character). `entryOf`:
 * the entry of a list item (default: the item itself).
 */
export function forPreset<T>(list: T[], who?: RulesFor, entryOf: (x: T) => Entry | undefined = x => x as unknown as Entry): T[] {
  const id = presetFor(who).id
  const key = (e: Entry) => `${e.type}:${e.name.trim().toLowerCase()}`
  const fit = list.filter(x => fitsPreset(entryOf(x), who))
  const own = new Set(fit.map(entryOf).filter((e): e is Entry => !!e && (e.fields.presets ?? []).includes(id)).map(key))
  return fit.filter(x => { const e = entryOf(x); return !e || !!e.fields.presets?.length || !own.has(key(e)) })
}
/** The names of presets by their ids ("Shadowdark"; an id the world doesn't have reads as itself). */
export const presetNames = (ids: string[] | undefined) => (ids ?? []).map(id => presets.value.find(p => p.id === id)?.name ?? id).join(', ')
/** The characters playing by a preset (by its id; those with none or an unknown one play by the default). */
export const charactersOn = (id: string): Entry[] => (state.db ? Object.values(state.db.entries) : [])
  .filter(e => e.type === 'pc' && presetFor(e).id === id)

/** The preset the Ruleset page shows and changes (only this window's choice, not the world's); the default at first. */
const editingId = ref<string | null>(null)
export const editedPreset = computed<RulePreset>(() => presets.value.find(p => p.id === editingId.value) ?? activePreset.value)
export const editPreset = (id: string) => { editingId.value = id }

/** The ability score increases the creator offers, in order (a world from before the switches keeps what its old
 * "Ability score increase" rule allowed). */
export function bonusSources(who?: RulesFor): ('background' | 'species' | 'subrace' | 'custom')[] {
  const v = presetFor(who).values
  const on = (id: string, fallback: string) => (v[id] ?? fallback) === 'on'
  const out: ('background' | 'species' | 'subrace' | 'custom')[] = []
  if (on('bonusBackground', 'on')) out.push('background')
  if (on('bonusSpecies', 'on')) out.push('species')
  if (on('bonusSubrace', 'off')) out.push('subrace')
  if (on('bonusCustom', 'on') || !out.length) out.push('custom')
  return out
}
/** How a rule works for a character (its preset), in a preset, or by default. */
export const rule = (id: string, who?: RulesFor): string => presetFor(who).values[id] ?? ruleDef(id)?.default ?? ''
/** Whether any of the world's presets plays a rule this way (items are shared: an item shows a field one of them uses). */
export const anyPresetHas = (id: string, value: string) => presets.value.some(p => rule(id, p) === value)
/** A number rule's value (the point buy budget, the level cap), kept in its range. */
export function ruleNumber(id: string, who?: RulesFor): number {
  const d = ruleDef(id), n = Number(rule(id, who))
  const v = Number.isFinite(n) ? n : Number(d?.default ?? 0)
  return d?.number ? Math.min(d.number.max, Math.max(d.number.min, Math.round(v))) : v
}
/** How long a short and a long rest take (the Ruleset's "Rest lengths"), in words. */
export function restLengths(who?: RulesFor): { short: string; long: string } {
  if (oneRest(who)) return { short: '', long: '8 hours\u2019 sleep and a ration' }
  const r = rule('restLength', who)
  return r === 'gritty' ? { short: '8 hours', long: '7 days' } : r === 'heroic' ? { short: '5 minutes', long: '1 hour' } : { short: '1 hour', long: '8 hours' }
}
/** Whether a long rest gives hit points back by itself (else the character spends Hit Dice: slow natural healing).
 * With one kind of rest (Shadowdark) it always does. */
export const longRestHeals = (who?: RulesFor) => oneRest(who) || rule('longRestHp', who) !== 'none'
/** One kind of rest (Shadowdark): no Hit Dice and no short rest; what recharges on any rest comes back on it. */
export const oneRest = (who?: RulesFor) => rule('rests', who) === 'one'
/** A rest in words: "short rest", "long rest", or just "rest" where there's only one kind. */
export const restWord = (kind: 'short' | 'long', who?: RulesFor) => (oneRest(who) ? 'rest' : `${kind} rest`)
/** Rest words in a text for one kind of rest (Shadowdark): "1/long rest" → "1/rest", "Short rest" → "Rest". */
export const restText = (text: string, who?: RulesFor) => (oneRest(who) ? text.replace(/\b(short|long) rest/gi, m => (m[0] === m[0].toUpperCase() ? 'Rest' : 'rest')) : text)
/** How many levels the Constitution modifier counts for: all of them, or level 1 only (Shadowdark). */
export const conLevels = (level: number, who?: RulesFor) => (rule('hpCon', who) === 'first' ? Math.min(1, level) : level)
/** The highest level characters reach (the Ruleset's level cap, 20 standard). */
export const levelCap = (who?: RulesFor) => ruleNumber('levelCap', who)
/** Whether the levels that give a feat offer any feat, or only the Ability Score Improvement (the Ruleset's "Feats"). */
export const featsAllowed = (who?: RulesFor) => rule('feats', who) !== 'asi'
/** The Ability Score Improvement feat (by name: worlds name it the same). */
export const isAsiFeat = (name: string) => /^ability score improvement$/i.test(name.trim())
/** The ability score methods the creator offers (typed in, if none is). */
export function scoreMethods(who?: RulesFor): ('array' | 'pointbuy' | 'typed')[] {
  const out: ('array' | 'pointbuy' | 'typed')[] = []
  if (rule('scoreArray', who) === 'on') out.push('array')
  if (rule('scorePointBuy', who) === 'on') out.push('pointbuy')
  if (rule('scoreTyped', who) === 'on' || !out.length) out.push('typed')
  return out
}
/** Whether a preset's rule differs from the Standard default. */
export const changedFromDefault = (p: RulePreset, id: string) =>
  id === 'currency' ? JSON.stringify(currency()) !== STANDARD_JSON : p.values[id] != null && p.values[id].trim() !== (ruleDef(id)?.default ?? '')

const STANDARD_JSON = JSON.stringify(STANDARD_CURRENCY)
/** A currency as stored, the standard one if there's none or it can't be read. */
export function readCurrency(raw: string | undefined): Currency {
  if (raw) { try { return cleanCurrency(JSON.parse(raw)) } catch { /* unreadable: the standard */ } }
  return STANDARD_CURRENCY
}
const worldCurrency = computed(() => readCurrency(state.db?.meta.currency))
/** The world's coins (on the Ruleset page, for every preset: money belongs to the setting). */
export const currency = (): Currency => worldCurrency.value
/** An amount (in base coins) in words, in the world's currency: "12 gp 5 sp". */
export const formatMoney = (cp: unknown): string => formatCoins(cp, currency())
/** What the main coin (gold) is worth in base coins: the rules' "gp" (crafting, rarity prices) count in it. */
export const mainCoin = () => mainWorth(currency())
/** Set the world's currency (the standard one is stored as no value). */
export function setCurrency(c: Currency) {
  const m = db().meta
  const json = JSON.stringify(cleanCurrency(c))
  if (json === STANDARD_JSON) delete m.currency; else m.currency = json
  touch()
}

/** The stored rules, made on the first change. */
function meta(): RulesMeta {
  const m = db().meta
  return (m.rules ??= { presets: presets.value.map(p => ({ ...p, values: { ...p.values } })), active: activePreset.value.id })
}
/** A preset's id: random, so it stays the same through renames and is unique across worlds (presets are exported). */
const newId = () => 'p-' + crypto.randomUUID()

/** The stored preset the Ruleset page is changing. */
const edited = (m: RulesMeta) => m.presets.find(x => x.id === editedPreset.value.id) ?? m.presets[0]
/** Set how a rule works in the preset being edited. */
export function setRule(id: string, value: string) {
  const p = edited(meta())
  if (value === ruleDef(id)?.default) delete p.values[id]; else p.values[id] = value
  touch()
}
/** Store a value of the edited preset that isn't one of the rules' choices (the conditions as JSON); none: standard. */
export function setPresetValue(id: string, value: string | undefined) {
  const p = edited(meta())
  if (value === undefined) delete p.values[id]; else p.values[id] = value
  touch()
}
/** A new preset, a copy of the one being edited, edited next (the default stays). */
export function addPreset(name: string): RulePreset {
  const m = meta(), from = edited(m)
  const p: RulePreset = { id: newId(), name: name.trim() || 'New preset', values: { ...from.values } }
  m.presets.push(p)
  // what the world keeps per preset comes along: items' numbers, NPCs' and creatures' stat blocks, entries' preset tags
  for (const e of Object.values(state.db?.entries ?? {})) {
    let hit = false
    for (const k of ['presetStats', 'stats'] as const) {
      const per = e.fields[k] as Record<string, unknown> | undefined
      if (per?.[from.id] != null && per[p.id] == null) { e.fields[k] = { ...per, [p.id]: JSON.parse(JSON.stringify(per[from.id])) } as never; hit = true }
    }
    if (Array.isArray(e.fields.presets) && e.fields.presets.includes(from.id) && !e.fields.presets.includes(p.id)) { e.fields.presets = [...e.fields.presets, p.id]; hit = true }
    if (hit) e.updated = new Date().toISOString()
  }
  editPreset(p.id)
  touch()
  return p
}
export function renamePreset(id: string, name: string) {
  const p = meta().presets.find(x => x.id === id)
  if (p && name.trim()) { p.name = name.trim(); touch() }
}
/** Why a preset can't be removed now: the last one, the default, or characters play by it. */
export function cannotDelete(id: string): string | undefined {
  if (presets.value.length < 2) return 'It is the only preset.'
  if (id === activePreset.value.id) return 'It is the default for new characters; make another one the default first.'
  if (state.db?.tracker?.rules === id) return 'The fight in the Combat tracker plays by it; pick other rules there first.'
  const who = charactersOn(id)
  if (who.length) return `Used by ${who.length} character${who.length === 1 ? '' : 's'}: ${who.slice(0, 5).map(e => e.name).join(', ')}${who.length > 5 ? '…' : ''}.`
  return undefined
}
/** What still refers to a preset: entries tagged for it, and entries holding its numbers (items) or stat blocks. */
export function presetRefs(id: string): { tagged: number; blocks: number } {
  const all = Object.values(state.db?.entries ?? {})
  return {
    tagged: all.filter(e => Array.isArray(e.fields.presets) && e.fields.presets.includes(id)).length,
    blocks: all.filter(e => (['presetStats', 'stats'] as const).some(k => (e.fields[k] as Record<string, unknown> | undefined)?.[id] != null)).length,
  }
}
/** Remove a preset nobody plays by (cannotDelete says when not), and what refers to it: its tag (an entry tagged only
 * for it is then for every preset) and its item numbers and stat blocks. */
export function deletePreset(id: string) {
  if (cannotDelete(id)) return
  const m = meta()
  for (const e of Object.values(state.db?.entries ?? {})) {
    let hit = false
    if (Array.isArray(e.fields.presets) && e.fields.presets.includes(id)) { const l = e.fields.presets.filter(x => x !== id); if (l.length) e.fields.presets = l; else delete e.fields.presets; hit = true }
    for (const k of ['presetStats', 'stats'] as const) {
      const per = e.fields[k] as Record<string, unknown> | undefined
      if (per?.[id] != null) { const { [id]: _gone, ...rest } = per; if (Object.keys(rest).length) e.fields[k] = rest as never; else delete e.fields[k]; hit = true }
    }
    if (hit) e.updated = new Date().toISOString()
  }
  m.presets = m.presets.filter(x => x.id !== id)
  if (editingId.value === id) editingId.value = null
  touch()
}
/** Presets from a preset's file (transfer.ts), by their own ids: only those the world doesn't have. */
export function addImportedPresets(list: RulePreset[]) {
  const m = meta()
  for (const p of list) if (!m.presets.some(x => x.id === p.id)) m.presets.push({ id: p.id, name: p.name, values: { ...p.values } })
  touch()
}
/** Make a preset the world's default (new characters, and wherever no character is involved). */
export function setActivePreset(id: string) { const m = meta(); if (m.presets.some(x => x.id === id)) { m.active = id; touch() } }
