// Describes every entry type: its label, fields and dropdown options.
// Forms and pages are generated from this, so adding a field here is enough.
import type {
  PresetStats,
  Abilities, AbilityBonus, CharacterSheet, ClassBasics, Equipment, Regain, SpellArea, Speeds, ClassLine, Copper, GearEffect, ItemSpell, SpellRoll, Trait, MapRoute, MapScale, Requirements, EncounterLine, EntryType, Id, Pin, RankLine, RecipeLine, MusicLink, RelationKind, Statblock, StockLine, WorldDate,
} from './types'

export type FieldKind =
  | 'text' | 'longtext' | 'number' | 'bool' | 'select' | 'list' | 'money' | 'weight'
  | 'ref' | 'refs' | 'date' | 'recipe' | 'stock' | 'stats' | 'abilities' | 'combatants' | 'pins' | 'ranks' | 'sheet' | 'classes' | 'effects' | 'itemSpells' | 'requires' | 'mapData' | 'speciesTraits' | 'abilityBonus' | 'skills' | 'equipment' | 'spellRolls' | 'classBasics' | 'speeds' | 'regain' | 'spellArea' | 'srdClass' | 'presets' | 'presetStats'
  // A picture in the data folder (its path), copied along when the entry is exported or published.
  | 'image'
  // Web links to play at the table (world/musicLinks.ts, MusicLinks.vue).
  | 'music'

export interface FieldDef {
  key: string
  label: string
  kind: FieldKind
  /** A text field's hint while it's empty. */
  placeholder?: string
  /** A choice field's starting options (see lists.ts: the world's lists are managed on the Lists page). */
  options?: readonly string[]
  /** The list it picks from, when several fields share one; otherwise "<type>.<key>". */
  list?: string
  /** Options the app relies on: they can be renamed but not removed. */
  fixed?: readonly string[]
  /** For ref/refs: which entry types may be picked. */
  to?: readonly EntryType[]
  /** For ref: only entries whose field has one of these values, e.g. Tool items. */
  pick?: { readonly field: string; readonly is: readonly string[] }
  /** Only show when another field has one of these values, e.g. weapon fields when kind = Weapon. */
  when?: { readonly field: string; readonly is: readonly string[] }
  group?: string
  /** Only for the GM: left out of exports and publishes without GM-only text, and kept on import when a file has none. */
  dmOnly?: true
}

export interface TypeDef {
  type: EntryType
  label: string
  plural: string
  icon: string
  fields: readonly FieldDef[]
}

const SIZES = ['Tiny', 'Small', 'Medium', 'Large', 'Huge', 'Gargantuan']
const ABILITY = ['Strength', 'Dexterity', 'Constitution', 'Intelligence', 'Wisdom', 'Charisma']
export const DAMAGE = ['Acid', 'Bludgeoning', 'Cold', 'Fire', 'Force', 'Lightning', 'Necrotic', 'Piercing', 'Poison', 'Psychic', 'Radiant', 'Slashing', 'Thunder']
const SPELL_LEVELS = ['Cantrip', '1', '2', '3', '4', '5', '6', '7', '8', '9']
/** The classes the app has built-in SRD tables for (classRules.ts); a class entry's "Built-in rules" picks one. */
export const SRD_CLASSES = ['Artificer', 'Barbarian', 'Bard', 'Cleric', 'Druid', 'Fighter', 'Monk', 'Paladin', 'Ranger', 'Rogue', 'Sorcerer', 'Warlock', 'Wizard'] as const

export const PLACE_KINDS = ['Shop', 'Tavern', 'Temple', 'Dungeon', 'Landmark', 'Plane']
export const ITEM_KINDS = ['Weapon', 'Armor', 'Tool', 'Potion', 'Poison', 'Ingredient', 'Scroll', 'Tome', 'Ring', 'Accessory', 'Clothing', 'Instrument', 'Adventuring Gear', 'Container', 'Spellcasting focus', 'Flask', 'Other']
/** What an item can be used as, where the app counts it (an item's Used as field, items.ts). */
export const USED_AS = ['Rations', 'Ammunition', 'Light', 'Component pouch'] as const
/** The kinds of ammunition, each what some weapons shoot (items.ts ammoFor: a bow arrows, a crossbow bolts). */
export const AMMO_KINDS = ['Arrows', 'Bolts', 'Bullets', 'Needles'] as const
/** How long a light burns when its item doesn't say (a torch, a lantern's oil, a candle: an hour). */
export const LIGHT_MINUTES = 60

// What a character can be proficient with. An item says which of these it is (a weapon's category and base
// weapon, an armor's type; a Tool item is the tool), and the sheet's proficiencies pick from the same lists.
const WEAPON_CATEGORIES = ['Simple', 'Martial']
// the training an armor needs (clothing is an item kind of its own: no training, never armor)
const ARMOR_TYPES = ['Light', 'Medium', 'Heavy', 'Shield']
/** The standard weapons and their category, so a weapon's category can be told from its base weapon. */
export const SIMPLE_WEAPONS = ['Club', 'Dagger', 'Greatclub', 'Handaxe', 'Javelin', 'Light Hammer', 'Mace', 'Quarterstaff', 'Sickle', 'Spear', 'Dart', 'Light Crossbow', 'Shortbow', 'Sling']
/** The weapon masteries (2024): what a character who masters a weapon can do with it (notes on the Lists page). */
export const MASTERIES = ['Cleave', 'Graze', 'Nick', 'Push', 'Sap', 'Slow', 'Topple', 'Vex']
/** Each base weapon's mastery, as in the SRD; a weapon item can name another. */
export const MASTERY_OF: Record<string, string> = {
  Club: 'Slow', Dagger: 'Nick', Greatclub: 'Push', Handaxe: 'Vex', Javelin: 'Slow', 'Light Hammer': 'Nick', Mace: 'Sap', Quarterstaff: 'Topple',
  Sickle: 'Nick', Spear: 'Sap', Dart: 'Vex', 'Light Crossbow': 'Slow', Shortbow: 'Vex', Sling: 'Slow',
  Battleaxe: 'Topple', Flail: 'Sap', Glaive: 'Graze', Greataxe: 'Cleave', Greatsword: 'Graze', Halberd: 'Cleave', Lance: 'Topple', Longsword: 'Sap',
  Maul: 'Topple', Morningstar: 'Sap', Pike: 'Push', Rapier: 'Vex', Scimitar: 'Nick', Shortsword: 'Vex', Trident: 'Topple', 'War Pick': 'Sap',
  Warhammer: 'Push', Whip: 'Slow', Blowgun: 'Vex', 'Hand Crossbow': 'Vex', 'Heavy Crossbow': 'Push', Longbow: 'Slow',
}
/** The standard weapon properties (the Weapon properties list starts with them; more can be added there). */
export const WEAPON_PROPERTIES = ['Ammunition', 'Finesse', 'Heavy', 'Light', 'Loading', 'Reach', 'Special', 'Thrown', 'Two-Handed', 'Versatile']
export const MARTIAL_WEAPONS = ['Battleaxe', 'Flail', 'Glaive', 'Greataxe', 'Greatsword', 'Halberd', 'Lance', 'Longsword', 'Maul', 'Morningstar', 'Pike', 'Rapier', 'Scimitar', 'Shortsword', 'Trident', 'War Pick', 'Warhammer', 'Whip', 'Blowgun', 'Hand Crossbow', 'Heavy Crossbow', 'Longbow', 'Net']

const W = { field: 'kind', is: ['Weapon'] }
/** Kinds of item worn, wielded or carried for what they do (not consumables and ingredients). */
const GEAR = { field: 'kind', is: ['Weapon', 'Armor', 'Tool', 'Tome', 'Ring', 'Accessory', 'Clothing', 'Instrument', 'Adventuring Gear', 'Container', 'Spellcasting focus', 'Flask', 'Other'] }
/** The kinds that can be a spellcasting focus: held or worn (armor: only a shield, ItemForm), and the focus kind itself. */
export const FOCUS_KINDS = ['Weapon', 'Armor', 'Ring', 'Accessory', 'Tome', 'Spellcasting focus']
/** A container (a backpack, a Bag of Holding): only it has room of its own (itemBasics holdsOf). */
const CONTAINER = { field: 'kind', is: ['Container'] }
const A = { field: 'kind', is: ['Armor'] }
const ING = { field: 'kind', is: ['Ingredient'] }
const CRAFT = { field: 'kind', is: ['Potion', 'Poison', 'Scroll', 'Other'] }
const SUMMONING = { field: 'spellType', is: ['Summoning'] }

/** A shop's fields, on a place or an NPC (items/shopPrices.ts hasShop). They're changed in the shop's section of the
 * page (ShopSection), never in the edit form. `shop`: there's a shop, even before it has stock (false: a Shop or Tavern
 * place whose shop the GM removed). */
const SHOP = [
  { key: 'shop', label: 'Shop', kind: 'bool', group: 'Shop' },
  { key: 'markup', label: 'Price markup', kind: 'number', group: 'Shop' },
  // The item kinds it buys from the party, at their value ÷ the markup (items/shopPrices.ts); none: it doesn't buy.
  { key: 'buys', label: 'Buys', kind: 'list', options: ITEM_KINDS, group: 'Shop' },
  // The money it has for buying from the party: a till, what it sells adds to it (items/shopPrices.ts shopBudget).
  { key: 'budget', label: 'Budget', kind: 'money', group: 'Shop' },
] as const
const STOCK = { key: 'stock', label: 'Stock', kind: 'stock', group: 'Shop' } as const

export const SCHEMA = [
  {
    type: 'npc', label: 'NPC', plural: 'NPCs', icon: '👤', fields: [
      // Who they are, under the name (NpcForm): what they do, how they stand with the party, alive or not.
      { key: 'occupation', label: 'Occupation', kind: 'text' },
      { key: 'attitude', label: 'Attitude', kind: 'select', options: ['Friendly', 'Indifferent', 'Hostile'], dmOnly: true },
      { key: 'status', label: 'Status', kind: 'text' },
      { key: 'statusSince', label: 'Since', kind: 'date' },
      { key: 'race', get label() { return speciesWord() }, kind: 'ref', to: ['race'], group: 'Appearance' },
      { key: 'gender', label: 'Gender', kind: 'text', group: 'Appearance' },
      { key: 'age', label: 'Age', kind: 'text', group: 'Appearance' },
      // The age is worked out from it and the world's date.
      { key: 'born', label: 'Born', kind: 'date', group: 'Appearance' },
      { key: 'hair', label: 'Hair', kind: 'text', group: 'Appearance' },
      { key: 'eyes', label: 'Eyes', kind: 'text', group: 'Appearance' },
      { key: 'skin', label: 'Skin', kind: 'text', group: 'Appearance' },
      { key: 'clothing', label: 'Clothing', kind: 'text', group: 'Appearance' },
      // How to play them; each part is there once added. The secret never reaches the players.
      { key: 'personality', label: 'Traits', kind: 'list', group: 'Roleplay' },
      { key: 'ideals', label: 'Ideals', kind: 'longtext', group: 'Roleplay' },
      { key: 'bonds', label: 'Bonds', kind: 'longtext', group: 'Roleplay' },
      { key: 'flaws', label: 'Flaws', kind: 'longtext', group: 'Roleplay' },
      { key: 'voice', label: 'Voice & mannerisms', kind: 'longtext', group: 'Roleplay' },
      { key: 'wants', label: 'Wants', kind: 'longtext', group: 'Roleplay' },
      { key: 'secret', label: 'Secret', kind: 'longtext', group: 'Roleplay', dmOnly: true },
      // One stat block per rule preset (by preset id); none for a preset shows nothing (encounter.ts statsOf).
      { key: 'stats', label: 'Stats', kind: 'stats', group: 'Stats' },
      // a merchant's own shop (ShopSection)
      ...SHOP, STOCK,
    ],
  },
  {
    type: 'pc', label: 'Player character', plural: 'Player characters', icon: '🛡️', fields: [
      { key: 'player', label: 'Player', kind: 'text' },
      // Classes and their levels are set on the sheet (Edit page); the level is the sum, or this one without a class.
      { key: 'classLevels', label: 'Classes', kind: 'classes' },
      { key: 'level', label: 'Level', kind: 'number' },
      { key: 'campaigns', label: 'Campaigns', kind: 'refs', to: ['campaign'] },
      // Its skills, tool and features count on the sheet (species.ts); the player can swap any of them.
      { key: 'background', label: 'Background', kind: 'ref', to: ['background'] },
      // The same appearance as an NPC's (edited with NpcAppearance).
      { key: 'race', get label() { return speciesWord() }, kind: 'ref', to: ['race'], group: 'Appearance' },
      { key: 'gender', label: 'Gender', kind: 'text', group: 'Appearance' },
      { key: 'age', label: 'Age', kind: 'text', group: 'Appearance' },
      { key: 'born', label: 'Born', kind: 'date', group: 'Appearance' },
      { key: 'hair', label: 'Hair', kind: 'text', group: 'Appearance' },
      { key: 'eyes', label: 'Eyes', kind: 'text', group: 'Appearance' },
      { key: 'skin', label: 'Skin', kind: 'text', group: 'Appearance' },
      { key: 'clothing', label: 'Clothing', kind: 'text', group: 'Appearance' },
      // Filled in on the PC's page, which is the character sheet.
      { key: 'sheet', label: 'Character sheet', kind: 'sheet' },
    ],
  },
  {
    type: 'organization', label: 'Organization', plural: 'Organizations', icon: '⚑', fields: [
      { key: 'orgType', label: 'Type', kind: 'select', options: ['Clan', 'Family', 'Guild', 'Faith', 'Government', 'Military', 'Order', 'Tribe', 'Company', 'Crew', 'Cult', 'Other'] },
      { key: 'parent', label: 'Part of', kind: 'ref', to: ['organization'] },
      { key: 'seat', label: 'Seat', kind: 'ref', to: ['place'] },
      // Edited with OrgForm: where else it is, how it stands with the party, what it's after, what joining gives.
      { key: 'presence', label: 'Present in', kind: 'refs', to: ['place'] },
      { key: 'attitude', label: 'Attitude', kind: 'select', options: ['Friendly', 'Indifferent', 'Hostile'], dmOnly: true },
      { key: 'goals', label: 'Goals', kind: 'longtext' },
      { key: 'secret', label: 'Secret', kind: 'longtext', dmOnly: true },
      { key: 'teaches', label: 'Membership offers', kind: 'refs', to: ['subclass', 'spell', 'feat', 'item'] },
      { key: 'ranks', label: 'Ranks', kind: 'ranks' },
    ],
  },
  {
    type: 'place', label: 'Place', plural: 'Places', icon: '📍', fields: [
      // No size categories (world, region, city…): places nest freely, "Located in" is what matters.
      // A kind is only for places worth filtering by (a Shop's stock is its shop, which any place may have).
      { key: 'placeType', label: 'Kind', kind: 'select', options: PLACE_KINDS, fixed: ['Shop', 'Tavern'] },
      { key: 'parent', label: 'Located in', kind: 'ref', to: ['place'] },
      // any place may have a shop (ShopSection), whatever its kind
      ...SHOP,
      { key: 'shopkeeper', label: 'Keeper', kind: 'ref', to: ['npc'], group: 'Shop' },
      STOCK,
      { key: 'map', label: 'Map image', kind: 'image', group: 'Map' },
      { key: 'pins', label: 'Pins', kind: 'pins', group: 'Map' },
      // Set and drawn on the map itself (travel.ts), not in the form.
      { key: 'mapScale', label: 'Map scale', kind: 'mapData', group: 'Map' },
      { key: 'routes', label: 'Routes', kind: 'mapData', group: 'Map' },
    ],
  },
  {
    // its name is the Ruleset's word for it ("What species is called": Species by default; speciesWord below)
    type: 'race', get label() { return speciesWord() }, get plural() { return speciesWord(true) }, icon: '🧬', fields: [
      // The rule presets it belongs to (preset ids; none: every preset): pickers offer it to characters of those only.
      { key: 'presets', label: 'Rule presets', kind: 'presets' },
      // A subrace is a race of its own that names its main race here (Hill Dwarf: Subrace of Dwarf).
      { key: 'parent', label: 'Subrace of', kind: 'ref', to: ['race'] },
      // Left out of the character wizard (a monster race, a lost people); a main race takes its subraces with it.
      { key: 'notPlayable', label: 'Not playable', kind: 'bool' },
      { key: 'size', label: 'Size', kind: 'select', options: SIZES, list: 'size' },
      // Sizes the player may pick instead (a "Medium or Small" species); the pick is on the character's sheet.
      { key: 'otherSizes', label: 'Or size', kind: 'list', options: SIZES, list: 'size' },
      { key: 'creatureType', label: 'Creature type', kind: 'select', options: ['Aberration', 'Beast', 'Celestial', 'Construct', 'Dragon', 'Elemental', 'Fey', 'Fiend', 'Giant', 'Humanoid', 'Monstrosity', 'Ooze', 'Plant', 'Undead'], list: 'creature.creatureType' },
      // Walking, swimming, flying, climbing and burrowing speeds in feet (data version 30; it was text before).
      { key: 'speeds', label: 'Speed', kind: 'speeds' },
      // What the race may add to ability scores; not added on its own (abilityBonus.ts).
      { key: 'abilityIncrease', label: 'Ability scores', kind: 'abilityBonus' },
      // Languages of the language list (data version 31; names before), and how many more the player picks.
      { key: 'languages', label: 'Languages', kind: 'list', options: [], list: 'language' },
      { key: 'languageChoices', label: 'Languages of choice', kind: 'number' },
      // What the species gives a character (species.ts): effects, proficiencies, spells, uses, choices.
      { key: 'speciesTraits', label: 'Traits', kind: 'speciesTraits' },
    ],
  },
  {
    // A character's background (2024 rules): what it may add to ability scores and its starting equipment are kept
    // for the character creation wizard; its skills, tool and features count on the sheet (species.ts).
    type: 'background', label: 'Background', plural: 'Backgrounds', icon: '🎒', fields: [
      // The rule presets it belongs to (preset ids; none: every preset): pickers offer it to characters of those only.
      { key: 'presets', label: 'Rule presets', kind: 'presets' },
      { key: 'abilityIncrease', label: 'Ability scores', kind: 'abilityBonus' },
      { key: 'originFeat', label: 'Origin feat', kind: 'ref', to: ['feat'] },
      // Which version of the feat, if it has several ("Cleric" for Magic Initiate).
      { key: 'originFeatNote', label: 'Feat option', kind: 'text' },
      { key: 'skillProfs', label: 'Skills', kind: 'skills' },
      // One Tool item is granted; with several, the player picks one of them (one kind of gaming set).
      { key: 'toolProfs', label: 'Tool', kind: 'refs', to: ['item'], pick: { field: 'kind', is: ['Tool', 'Instrument'] } }, // an instrument is a tool (the Entertainer's)
      // With several tools: it gives all of them (instead of the player picking one).
      { key: 'toolsAll', label: 'All tools', kind: 'bool' },
      { key: 'equipment', label: 'Equipment', kind: 'equipment' },
      // Anything else it gives, as species traits: features, effects, more proficiencies, spells, uses, choices.
      { key: 'speciesTraits', label: 'Features', kind: 'speciesTraits' },
    ],
  },
  {
    type: 'deity', label: 'Deity', plural: 'Deities', icon: '✨', fields: [
      // Edited with DeityForm, shown with DeityGlance; the deity list is the pantheon table.
      { key: 'rank', label: 'Rank', kind: 'select', options: ['Greater deity', 'Lesser deity', 'Demigod', 'Primordial', 'Other'], fixed: ['Greater deity', 'Lesser deity'] },
      { key: 'epithet', label: 'Epithet', kind: 'text' },
      // the cleric domains it offers (a domain's subclass is linked where the world has one)
      { key: 'domains', label: 'Domains', kind: 'list', options: ['Arcana', 'Death', 'Forge', 'Grave', 'Knowledge', 'Life', 'Light', 'Nature', 'Order', 'Peace', 'Tempest', 'Trickery', 'Twilight', 'War'] },
      { key: 'portfolio', label: 'Portfolio', kind: 'list' },
      { key: 'alignment', label: 'Alignment', kind: 'text' },
      // where it dwells: its realm (Brightwater) on a plane (the Outlands); linked when a place has the name
      { key: 'realm', label: 'Realm', kind: 'text' },
      { key: 'plane', label: 'Home plane', kind: 'text' },
      { key: 'worshippers', label: 'Typical worshippers', kind: 'text' },
      { key: 'symbol', label: 'Symbol', kind: 'text' },
      { key: 'symbolImage', label: 'Symbol picture', kind: 'image' },
      // the calendar's holidays that are its holy days (by name)
      { key: 'holyDays', label: 'Holy days', kind: 'list' },
      // the subclasses it is the patron of (a warlock's patron)
      { key: 'patronOf', label: 'Patron of', kind: 'refs', to: ['subclass'] },
    ],
  },
  {
    type: 'creature', label: 'Creature', plural: 'Creatures', icon: '🐉', fields: [
      // One stat block per rule preset (by preset id), its type in it (the list "creature.creatureType", lists.ts).
      { key: 'stats', label: 'Stats', kind: 'stats', group: 'Stats' },
    ],
  },
  {
    type: 'item', label: 'Item', plural: 'Items', icon: '🗡️', fields: [
      // (Ring and Accessory work while worn, Instrument is a Bard's focus: items.ts and sheet.ts read them)
      { key: 'kind', label: 'Kind', kind: 'select', options: ITEM_KINDS, fixed: ['Weapon', 'Armor', 'Tool', 'Potion', 'Poison', 'Ingredient', 'Scroll', 'Ring', 'Accessory', 'Clothing', 'Instrument', 'Container', 'Spellcasting focus', 'Other'] },
      { key: 'spell', label: 'Spell', kind: 'ref', to: ['spell'], when: { field: 'kind', is: ['Scroll'] } },
      { key: 'subtype', label: 'Subtype', kind: 'text' },
      // the kind of tool or instrument it is (Elmar's Lyre: Lyre; Lyre itself: Lyre): what proficiency covers it
      { key: 'toolType', label: 'Type', kind: 'ref', to: ['item'], pick: { field: 'kind', is: ['Tool', 'Instrument'] }, when: { field: 'kind', is: ['Tool', 'Instrument'] } },
      // A spellcasting focus it is: the focus kind (an orb, a holy symbol, a wand), or something held or worn that's one
      // too (a quarterstaff that's an arcane focus, a shield with an emblem, an amulet). One or several (a quarterstaff:
      // arcane and druidic); a single one from before is read the same (items.ts focusesOf). In "what it gives" (ItemForm).
      { key: 'focus', label: 'Spellcasting focus', kind: 'list', options: ['Arcane focus', 'Druidic focus', 'Holy symbol'], fixed: ['Arcane focus', 'Druidic focus', 'Holy symbol'], when: { field: 'kind', is: FOCUS_KINDS } },
      // What it's used as, where the app counts it (items.ts): Rations (eaten on a long rest, the Ruleset's "Rations on
      // a long rest"), Ammunition of a kind (what a weapon shoots), a Light that burns so many minutes (the Combat page's
      // light timers; empty: an hour), a Component pouch (stands in for materials without a cost, like a focus).
      { key: 'usedAs', label: 'Used as', kind: 'select', options: USED_AS, fixed: USED_AS },
      { key: 'ammoKind', label: 'Ammunition', kind: 'select', options: AMMO_KINDS, fixed: AMMO_KINDS, when: { field: 'usedAs', is: ['Ammunition'] } },
      { key: 'burnMinutes', label: 'Burns (minutes)', kind: 'number', placeholder: String(LIGHT_MINUTES), when: { field: 'usedAs', is: ['Light'] } },
      { key: 'rarity', label: 'Rarity', kind: 'select', options: ['Common', 'Uncommon', 'Rare', 'Very rare', 'Legendary', 'Artifact'] },
      { key: 'magical', label: 'Magical', kind: 'bool' },
      { key: 'attunement', label: 'Requires attunement', kind: 'bool' },
      { key: 'value', label: 'Value', kind: 'money' },
      { key: 'weight', label: 'Weight', kind: 'weight' },
      // Inventory slots, where the Ruleset counts them, in whole numbers: the slots one of it takes (plate mail: 3; 0: none,
      // a backpack), or how many share one slot (arrows: 20 per slot). Empty: 1, or by its weight under a pound
      // (items.ts slotsOfItem). One or the other (ItemForm's "takes / fit in 1 slot").
      { key: 'slots', label: 'Inventory slots', kind: 'number' },
      { key: 'perSlot', label: 'Per slot', kind: 'number' },
      // a container's room with inventory slots (Shadowdark's Bag of Holding: 10): what's in it takes these, not the
      // character's (items.ts holdsOf, the Inventory's slot grid)
      { key: 'holds', label: 'Holds (slots)', kind: 'number', when: CONTAINER },
      // the same by weight (5e's Bag of Holding: 500 lb, a backpack 30): what's in it is listed in it, not in the pack;
      // a magic one's contents weigh nothing, an ordinary one's still count (items.ts counted)
      { key: 'holdsLb', label: 'Holds (lb)', kind: 'weight', when: CONTAINER },
      // what a pack comes with (an Explorer's Pack: a Backpack, a Bedroll, 10 Torches…), as a background's equipment
      // without coins: starting gear unpacks it, into the container among it (character/wizard.ts packOf)
      { key: 'contents', label: 'Contents', kind: 'equipment', when: { field: 'kind', is: ['Adventuring Gear', 'Container'] } },
      { key: 'summary', label: 'Short description', kind: 'longtext' },
      { key: 'weaponCategory', label: 'Weapon category', kind: 'select', options: WEAPON_CATEGORIES, fixed: WEAPON_CATEGORIES, when: W, group: 'Weapon' },
      { key: 'baseWeapon', label: 'Base weapon', kind: 'select', options: [...SIMPLE_WEAPONS, ...MARTIAL_WEAPONS].sort(), when: W, group: 'Weapon' },
      { key: 'damage', label: 'Damage', kind: 'text', when: W, group: 'Weapon' },
      { key: 'damageType', label: 'Damage type', kind: 'list', options: DAMAGE, when: W, group: 'Weapon' },
      { key: 'range', label: 'Range', kind: 'text', when: W, group: 'Weapon' },
      // the properties gear slots and attacks read (two hands, finesse, range…) stay in the list
      { key: 'properties', label: 'Properties', kind: 'list', options: WEAPON_PROPERTIES, list: 'weaponProperty', fixed: ['Ammunition', 'Finesse', 'Heavy', 'Light', 'Reach', 'Thrown', 'Two-Handed', 'Versatile'], when: W, group: 'Weapon' },
      // Its mastery, if not its base weapon's (MASTERY_OF); used by a character who masters it.
      { key: 'mastery', label: 'Mastery', kind: 'select', options: MASTERIES, list: 'weaponMastery', when: W, group: 'Weapon' },
      { key: 'traits', label: 'Properties', kind: 'list', options: [], list: 'ingredientProperty', when: ING, group: 'Ingredient' },
      { key: 'armorType', label: 'Armor type', kind: 'select', options: ARMOR_TYPES, fixed: ARMOR_TYPES, when: A, group: 'Armor' },
      // a magic armor's plain one (Wraith Chain: Mithral Chainmail): training in that armor covers this one too
      { key: 'baseArmor', label: 'Base armor', kind: 'ref', to: ['item'], pick: { field: 'kind', is: ['Armor'] }, when: A, group: 'Armor' },
      // A number (data version 31; text before): body armor's base AC, to which the armor type adds Dex (light: all,
      // medium: up to 2, heavy: none), or what a shield adds.
      { key: 'armorClass', label: 'Armor class', kind: 'number', when: A, group: 'Armor' },
      // where it's worn: armor's gear slot; clothing's too (Chest: under the armor, in the clothes slot; none: as much as
      // one likes) (gearSlots.ts slotsFor)
      { key: 'slot', label: 'Worn on', kind: 'select', options: ['Head', 'Chest', 'Cloak', 'Gloves', 'Boots', 'Shield'], when: { field: 'kind', is: ['Armor', 'Clothing'] } },
      // Heavy armor's (and some medium armor's) disadvantage on Stealth while worn.
      { key: 'stealthDis', label: 'Stealth disadvantage', kind: 'bool', when: A, group: 'Armor' },
      // What it does to whoever wears, wields or attunes it (items.ts, effects.ts); not for consumables and ingredients.
      // Who can use it (requirements.ts): checked when it's equipped, or attuned if it needs attunement.
      { key: 'requirements', label: 'Requirements', kind: 'requires', when: GEAR },
      // Its numbers under other rule presets, by preset id (items.ts itemFor): only what differs.
      { key: 'presetStats', label: 'Under other rule presets', kind: 'presetStats' },
      { key: 'effects', label: 'Effects', kind: 'effects', when: GEAR },
      // Spells it lets its user cast, and the charges they cost (items.ts).
      { key: 'charges', label: 'Charges', kind: 'number', when: GEAR },
      { key: 'recharge', label: 'Regains', kind: 'text', when: GEAR },
      // How many charges come back, and when (the sheet gives a number back on that rest, or asks for the dice roll).
      { key: 'regain', label: 'Regains', kind: 'regain', when: GEAR },
      // When its effects and features count: carried, equipped or attuned (by default: attuned if it needs
      // attunement, equipped if it can be, else carried).
      { key: 'worksWhile', label: 'Works while', kind: 'select', options: ['carried', 'equipped', 'attuned'], when: GEAR },
      { key: 'spells', label: 'Spells', kind: 'itemSpells', to: ['spell'], when: GEAR },
      // Its rules as features, like a feat's (species.ts): counted while it's in use, or while carried if it can't be
      // equipped or attuned (a flask, a pearl); listed on the sheet in play with uses, choices and spells.
      { key: 'speciesTraits', label: 'Features', kind: 'speciesTraits', when: GEAR },
      // The Tool item a recipe is crafted with (proficiency in it is what the Workbench checks).
      { key: 'craftingType', label: 'Crafted with', kind: 'ref', to: ['item'], pick: { field: 'kind', is: ['Tool'] }, when: CRAFT, group: 'Crafting' },
      { key: 'effect', label: 'Effect', kind: 'longtext', when: { field: 'kind', is: ['Potion', 'Poison', 'Other'] }, group: 'Crafting' },
      { key: 'recipe', label: 'Recipe', kind: 'recipe', when: CRAFT, group: 'Crafting' },
    ],
  },
  {
    type: 'spell', label: 'Spell', plural: 'Spells', icon: '🔮', fields: [
      // The rule presets it belongs to (preset ids; none: every preset): pickers offer it to characters of those only.
      { key: 'presets', label: 'Rule presets', kind: 'presets' },
      { key: 'level', label: 'Level', kind: 'select', options: SPELL_LEVELS, fixed: SPELL_LEVELS },
      { key: 'school', label: 'School', kind: 'select', options: ['Abjuration', 'Conjuration', 'Divination', 'Enchantment', 'Evocation', 'Illusion', 'Necromancy', 'Transmutation'] },
      { key: 'castingTime', label: 'Casting time', kind: 'text' },
      { key: 'range', label: 'Range', kind: 'text' },
      // Its area of effect: shape and size (20-foot-radius Sphere); shown with the range.
      { key: 'area', label: 'Area', kind: 'spellArea' },
      { key: 'duration', label: 'Duration', kind: 'text' },
      { key: 'concentration', label: 'Concentration', kind: 'bool' },
      { key: 'ritual', label: 'Ritual', kind: 'bool' },
      { key: 'verbal', label: 'Verbal', kind: 'bool', group: 'Components' },
      { key: 'somatic', label: 'Somatic', kind: 'bool', group: 'Components' },
      { key: 'material', label: 'Material', kind: 'text', group: 'Components' },
      { key: 'spellType', label: 'Type', kind: 'select', options: ['Attack', 'Saving throw', 'Healing', 'Buff', 'Debuff', 'Utility', 'Control', 'Summoning'], fixed: ['Attack', 'Saving throw'] },
      { key: 'savingThrow', label: 'Saving throw', kind: 'select', options: ABILITY, list: 'ability', fixed: ABILITY },
      // The creatures it calls (summons.ts): casting it adds them to the caster's companions and the fight; with several,
      // the player picks one (or, with a count, how many of each).
      { key: 'summons', label: 'Summons', kind: 'refs', to: ['creature'], when: SUMMONING, group: 'Summoning' },
      // How many it calls at its own level (Animate Dead: 1), and how many more per slot level above (2); none: one creature.
      { key: 'summonCount', label: 'How many', kind: 'number', when: SUMMONING, group: 'Summoning' },
      { key: 'summonCountUp', label: 'More per level above', kind: 'number', when: SUMMONING, group: 'Summoning' },
      // A familiar rolls its own initiative; other summons act right after their caster.
      { key: 'summonOwnTurn', label: 'Rolls its own initiative', kind: 'bool', when: SUMMONING, group: 'Summoning' },
      { key: 'classes', label: 'Classes', kind: 'refs', to: ['class'] },
      { key: 'summary', label: 'Short description', kind: 'longtext' },
      // What it rolls (spells.ts): damage, healing, temporary hit points, with how it grows; shown in the Spellbook.
      { key: 'rolls', label: 'Damage & healing', kind: 'spellRolls' },
      // Conditions it can cause.
      // (the ruleset's conditions, conditionList.ts: not one of the Lists page's lists)
      { key: 'conditions', label: 'Conditions', kind: 'list' },
      // What it does to a character while it lasts, counted on their sheet when they switch it on (effects.ts).
      { key: 'active', label: 'While active', kind: 'effects' },
    ],
  },
  {
    type: 'feat', label: 'Feat', plural: 'Feats', icon: '🎖️', fields: [
      // The rule presets it belongs to (preset ids; none: every preset): pickers offer it to characters of those only.
      { key: 'presets', label: 'Rule presets', kind: 'presets' },
      { key: 'category', label: 'Kind', kind: 'select', options: ['Origin Feat', 'General Feat', 'Fighting Style', 'Epic Boon', 'Other'] },
      { key: 'level', label: 'Level needed', kind: 'number' },
      { key: 'requires', label: 'Needs feats', kind: 'refs', to: ['feat'] },
      { key: 'prerequisite', label: 'Prerequisite (as written)', kind: 'text' },
      // What the app checks before the feat can be taken (level-up greys it out): scores, spellcasting, a feature.
      { key: 'requirements', label: 'Prerequisites checked', kind: 'requires' },
      // It can be taken more than once (Ability Score Improvement, Magic Initiate with another spell list).
      { key: 'repeatable', label: 'Repeatable', kind: 'bool' },
      { key: 'abilityIncrease', label: 'Ability score increase', kind: 'abilityBonus' },
      { key: 'source', label: 'Granted by', kind: 'ref', to: ['organization', 'race', 'background', 'subclass', 'deity', 'place', 'item'] },
      { key: 'summary', label: 'Description', kind: 'longtext' },
      // What it does on a sheet that has it (species.ts), like a race's traits: effects, uses, choices, spells.
      { key: 'speciesTraits', label: 'Features', kind: 'speciesTraits' },
    ],
  },
  {
    // A class's features (species.ts applies them by the character's level in that class). Characters, subclasses and
    // spells link to it by its id. `srd`: the app's built-in SRD table it starts from (classRules.ts), if any.
    type: 'class', label: 'Class', plural: 'Classes', icon: '⚔️', fields: [
      // The rule presets it belongs to (preset ids; none: every preset): pickers offer it to characters of those only.
      { key: 'presets', label: 'Rule presets', kind: 'presets' },
      { key: 'srd', label: 'Built-in rules', kind: 'srdClass' },
      // Hit die, saves, proficiencies, spellcasting and the rest: what it sets wins over the built-in SRD values.
      { key: 'basics', label: 'Class basics', kind: 'classBasics' },
      { key: 'speciesTraits', label: 'Features', kind: 'speciesTraits' },
    ],
  },
  {
    type: 'subclass', label: 'Subclass', plural: 'Subclasses', icon: '📜', fields: [
      // The rule presets it belongs to (preset ids; none: every preset): pickers offer it to characters of those only.
      { key: 'presets', label: 'Rule presets', kind: 'presets' },
      { key: 'class', label: 'Class', kind: 'ref', to: ['class'] },
      // A line under its name (the SRD's "Make a Deal with the Lower Planes"); the wizard shows it with the subclass.
      { key: 'tagline', label: 'Tagline', kind: 'text' },
      // Spellcasting it brings to a class without (an Eldritch Knight: a third caster with INT), as a class's basics.
      { key: 'basics', label: 'Spellcasting', kind: 'classBasics' },
      // Its features, by the character's level in the class.
      { key: 'speciesTraits', label: 'Features', kind: 'speciesTraits' },
    ],
  },
  {
    type: 'event', label: 'Event', plural: 'Events', icon: '⏳', fields: [
      { key: 'date', label: 'Date', kind: 'date' },
      { key: 'endDate', label: 'Until', kind: 'date' },
      { key: 'category', label: 'Category', kind: 'select', options: ['Historical Events', 'Miscellaneous Events', 'Holidays'], fixed: ['Historical Events'] },
      { key: 'places', label: 'Where', kind: 'refs', to: ['place'] },
    ],
  },
  {
    type: 'campaign', label: 'Campaign', plural: 'Campaigns', icon: '🎲', fields: [
      { key: 'status', label: 'Status', kind: 'select', options: ['Planned', 'Running', 'Finished', 'One-shot'] },
      { key: 'summary', label: 'Summary', kind: 'longtext' },
      // where its party is now (set from the place's page)
      { key: 'partyAt', label: 'The party is at', kind: 'ref', to: ['place'] },
      // characters a player shares (read-only here), put in the party from the campaign's page; one's own characters
      // name their campaigns themselves
      { key: 'members', label: "Players' characters", kind: 'refs', to: ['pc'] },
      // its sessions' colour on the calendar (empty: one of the palette's)
      { key: 'color', label: 'Colour on the calendar', kind: 'text' },
    ],
  },
  {
    type: 'session', label: 'Session', plural: 'Sessions', icon: '📅', fields: [
      { key: 'campaign', label: 'Campaign', kind: 'ref', to: ['campaign'] },
      { key: 'number', label: 'Number', kind: 'number' },
      { key: 'playedOn', label: 'Played on', kind: 'text', placeholder: 'the real-world date' },
      { key: 'date', label: 'In-world date', kind: 'date' },
      { key: 'players', label: 'Characters present', kind: 'refs', to: ['pc'] },
      { key: 'featured', label: 'Featured', kind: 'refs' },
      { key: 'loot', label: 'Loot', kind: 'refs', to: ['item'] },
      { key: 'music', label: 'Music', kind: 'music', dmOnly: true },
      // noted while playing, on the session's page (SessionLog); not on its Edit page
      { key: 'log', label: 'Log', kind: 'longtext', dmOnly: true },
      { key: 'onTimeline', label: 'Show on the timeline', kind: 'bool' },
    ],
  },
  {
    type: 'encounter', label: 'Encounter', plural: 'Encounters', icon: '⚔', fields: [
      // The rule preset it's fought under (tracker.ts fightPreset): its creatures' stat blocks, morale and dying.
      { key: 'presets', label: 'Rule presets', kind: 'presets' },
      { key: 'campaign', label: 'Campaign', kind: 'ref', to: ['campaign'] },
      { key: 'session', label: 'Session', kind: 'ref', to: ['session'] },
      { key: 'location', label: 'Where', kind: 'ref', to: ['place'] },
      { key: 'party', label: 'Party', kind: 'refs', to: ['pc'] },
      { key: 'creatures', label: 'Creatures', kind: 'combatants', group: 'Creatures' },
      { key: 'music', label: 'Music', kind: 'music', dmOnly: true },
      { key: 'notes', label: 'Notes', kind: 'longtext' },
    ],
  },
  {
    type: 'writing', label: 'Writing', plural: 'Writings', icon: '📖', fields: [
      { key: 'writingType', label: 'Type', kind: 'select', options: ['Book', 'Diary', 'Letter', 'Spoken record', 'Inscription', 'Other'] },
      { key: 'category', label: 'Category', kind: 'text' },
      { key: 'author', label: 'Author', kind: 'ref', to: ['npc', 'pc', 'organization', 'deity'] },
      { key: 'date', label: 'Written', kind: 'date' },
      // the world's languages (the Lists page); one written before that keeps its word
      { key: 'language', label: 'Language', kind: 'select', options: [], list: 'language' },
    ],
  },
  {
    type: 'note', label: 'Note', plural: 'Notes', icon: '🗒️', fields: [
      { key: 'category', label: 'Category', kind: 'text' },
      { key: 'campaign', label: 'Campaign', kind: 'ref', to: ['campaign'] },
    ],
  },
] as const satisfies readonly TypeDef[]

/** The word for a race entry: the Ruleset's (rules.ts sets this; the schema can't import the rules). */
let speciesWordOf: (plural: boolean) => string = plural => (plural ? 'Species' : 'Species')
export const speciesWord = (plural = false) => speciesWordOf(plural)
export function setSpeciesWord(f: (plural: boolean) => string) { speciesWordOf = f }
export const TYPES = Object.fromEntries(SCHEMA.map(t => [t.type, t])) as unknown as Record<EntryType, TypeDef>

// ---------- the fields' types, worked out from the schema above ----------

/** What a value of each field kind looks like in the data. */
export interface KindValue {
  text: string; longtext: string; number: number; bool: boolean; select: string; list: string[]
  money: Copper; weight: number; ref: Id; refs: Id[]; date: WorldDate
  recipe: RecipeLine[]; stock: StockLine[]; stats: Record<string, Statblock>; abilities: Abilities
  combatants: EncounterLine[]; pins: Pin[]; ranks: RankLine[]; sheet: CharacterSheet; classes: ClassLine[]; effects: GearEffect[]; itemSpells: ItemSpell[]; requires: Requirements; mapData: MapScale | MapRoute[]
  speciesTraits: Trait[]; abilityBonus: AbilityBonus; skills: string[]; equipment: Equipment; spellRolls: SpellRoll[]; classBasics: ClassBasics; speeds: Speeds; regain: Regain; spellArea: SpellArea; srdClass: string; presets: string[]; presetStats: Record<string, PresetStats>
  image: string
  music: MusicLink[]
}
type Defs = (typeof SCHEMA)[number]['fields'][number]
/** A field key used by any type. */
export type FieldKey = Defs['key']
/**
 * The fields of an entry: every key any type has, with the value its kind stores. A key two types share with
 * different kinds (a spell's level is a choice, a feat's a number) takes either. Typos don't compile.
 */
export type EntryFields = { [K in FieldKey]?: KindValue[Extract<Defs, { key: K }>['kind']] }
/** The fields looked up by a key only known while running (a column, a form field): untyped on purpose. */
export const byKey = (fields: EntryFields) => fields as Record<string, unknown>
/**
 * A value that counts as not filled in, the one rule every form, page and table uses: undefined, null, '', NaN, an
 * empty list, and an object whose values are all empty ({}, { walk: undefined }). `false` is a value (a switch set to
 * off); a yes/no field still stores none for off (data/edit.ts setField).
 */
export const isEmpty = (v: unknown): boolean => v == null || v === '' || (typeof v === 'number' && Number.isNaN(v))
  || (Array.isArray(v) ? !v.length : typeof v === 'object' && Object.values(v as object).every(isEmpty))
/** The fields of one type only. */
export type FieldsOf<T extends EntryType> = {
  [F in Extract<(typeof SCHEMA)[number], { type: T }>['fields'][number] as F['key']]?: KindValue[F['kind']]
}

/**
 * How each relation kind reads. `forward` is from a's side, `reverse` is the heading on b's page,
 * `verb` is how b's side reads in the editor. Symmetric kinds read the same from both sides.
 */
// Who can be on each side of a relation (left out = anything). The relation editor only offers
// the kinds that fit the entry, so an item isn't asked whether it's a "member of" something.
const PEOPLE: EntryType[] = ['npc', 'pc']
const BEINGS: EntryType[] = ['npc', 'pc', 'deity', 'creature']
export const RELATION_KINDS: Record<RelationKind, { forward: string; reverse: string; verb: string; symmetric?: boolean; dated: boolean; a?: EntryType[]; b?: EntryType[] }> = {
  member: { forward: 'member of', reverse: 'members', verb: 'has member', dated: true, a: [...BEINGS, 'organization'], b: ['organization'] },
  parent: { forward: 'parent of', reverse: 'child of', verb: 'child of', dated: false, a: BEINGS, b: BEINGS },
  sibling: { forward: 'sibling of', reverse: 'sibling of', verb: 'sibling of', symmetric: true, dated: false, a: BEINGS, b: BEINGS },
  spouse: { forward: 'spouse of', reverse: 'spouse of', verb: 'spouse of', symmetric: true, dated: true, a: BEINGS, b: BEINGS },
  ally: { forward: 'ally of', reverse: 'ally of', verb: 'ally of', symmetric: true, dated: true, a: [...BEINGS, 'organization'], b: [...BEINGS, 'organization'] },
  rival: { forward: 'rival of', reverse: 'rival of', verb: 'rival of', symmetric: true, dated: true, a: [...BEINGS, 'organization'], b: [...BEINGS, 'organization'] },
  mentor: { forward: 'mentor of', reverse: 'student of', verb: 'student of', dated: true, a: BEINGS, b: BEINGS },
  'lives-in': { forward: 'lives in', reverse: 'residents', verb: 'home of', dated: true, a: [...BEINGS, 'organization', 'race'], b: ['place'] },
  rules: { forward: 'rules', reverse: 'ruled by', verb: 'ruled by', dated: true, a: [...BEINGS, 'organization'], b: ['place', 'organization'] },
  owns: { forward: 'owns', reverse: 'owned by', verb: 'owned by', dated: true, a: [...PEOPLE, 'organization', 'deity', 'creature'], b: ['item', 'place', 'creature'] },
  worships: { forward: 'worships', reverse: 'worshipped by', verb: 'worshipped by', dated: true, a: [...PEOPLE, 'organization', 'race', 'creature'], b: ['deity'] },
  involved: { forward: 'involved in', reverse: 'involved', verb: 'involves', dated: false, b: ['event', 'session', 'campaign', 'encounter'] },
  related: { forward: 'related to', reverse: 'related to', verb: 'related to', symmetric: true, dated: false },
}

/** A type's name inside a sentence: lower case, but an abbreviation stays as it is ("New NPC", "New place"). */
export const typeWord = (t: EntryType) => TYPES[t].label.split(' ').map(w => (/^[A-Z]{2,}$/.test(w) ? w : w.toLowerCase())).join(' ')
/** The plural in running text, keeping acronyms ("NPCs", "player characters"). */
export const pluralWord = (t: EntryType) => TYPES[t].plural.split(' ').map(w => (/^[A-Z]{2,}s?$/.test(w) ? w : w.toLowerCase())).join(' ')
/** What a type is for, in a line: an empty list says it with its "New" button. */
export const TYPE_PURPOSE: Partial<Record<EntryType, string>> = {
  npc: 'The people of your world: who they are, how to play them, what they want.',
  place: 'Regions, cities and dungeons, inside one another, with maps and pins.',
  organization: 'Guilds, cults, courts and clans: their members, ranks and seats.',
  event: 'What happened and when: wars, coronations, the party’s deeds. They make the timeline.',
  deity: 'The gods: their domains, symbols and worshippers.',
  campaign: 'A campaign holds its sessions, the party and its encounters.',
  session: 'One evening of play: when it was, what happened, who was there.',
  encounter: 'A fight prepared ahead: the creatures and how many, loaded into Combat in one click.',
  pc: 'The players’ characters, with their sheets; the creator walks you through one.',
  creature: 'Monsters and beasts with statblocks, ready for Combat.',
  item: 'Weapons, armor, tools and treasure, with what they do on a sheet.',
  spell: 'Spells with their level, school, classes and what they do.',
  writing: 'Books, letters, songs and other texts of the world.',
  race: 'What a character can be born as (Elf, Dwarf, Human…), with its traits.',
  background: 'What a character did before adventuring: skills, a feat and starting gear.',
  class: 'A character class with its features, level by level.',
  subclass: 'A path within a class, chosen at a level, with its own features.',
  feat: 'An ability a character can take: what it gives and what it needs.',
  note: 'Your own notes: plans, lists, anything.',
}

/**
 * The fields an item holds that its kind doesn't use (a crafting Effect on a Spellcasting focus, damage on a ring; a
 * focus on armor that isn't a shield), and the same in its presets' own values. Only for the app's own kinds: an item
 * with no kind, or one of a world's own (the Lists page), keeps everything. Changing an item's kind removes them
 * (FieldInput); data step 36 removed those from before.
 */
export function staleItemFields(fields: EntryFields): { key: string; label: string }[] {
  const f = byKey(fields), kind = String(f.kind ?? '')
  if (!ITEM_KINDS.includes(kind)) return []
  const unused = (d: FieldDef) => (!!d.when && d.when.field === 'kind' && !d.when.is.includes(kind)) || (d.key === 'focus' && kind === 'Armor' && f.armorType !== 'Shield')
  const out = TYPES.item.fields.filter(d => unused(d) && !isEmpty(f[d.key])).map(d => ({ key: d.key, label: d.label }))
  const blocks = (f.presetStats ?? {}) as Record<string, Record<string, unknown>>
  for (const b of Object.values(blocks)) for (const k of Object.keys(b ?? {})) {
    const d = TYPES.item.fields.find(x => x.key === k)
    if (d && unused(d) && !out.some(x => x.key === `presetStats.${k}`)) out.push({ key: `presetStats.${k}`, label: `${d.label} (a preset's own)` })
  }
  return out
}
/** Remove what staleItemFields finds: the labels of what went. */
export function dropStaleItemFields(fields: EntryFields): string[] {
  const gone = staleItemFields(fields), f = byKey(fields)
  for (const g of gone) {
    if (!g.key.startsWith('presetStats.')) { delete f[g.key]; continue }
    const k = g.key.slice('presetStats.'.length), blocks = f.presetStats as Record<string, Record<string, unknown>>
    for (const [id, b] of Object.entries(blocks)) { delete b[k]; if (!Object.keys(b).length) delete blocks[id] }
    if (!Object.keys(blocks).length) delete f.presetStats
  }
  return gone.map(g => g.label)
}
