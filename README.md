# GM Notes

A local campaign wiki and toolkit for tabletop roleplaying games: the world and its people, campaigns and sessions,
characters, spells, items and crafting. Everything stays on your computer; players can follow along with their own
copy.

## Using it

GM Notes is a desktop app for Windows and macOS. Each world lives in its own folder, as a database plus its pictures,
files and backups.

- **Install:** each release's downloads are named after the system they're for. On Windows,
  `GM-Notes-<version>-Windows-Setup.exe` installs for your user and updates itself (a bar offers *Restart and
  update*). On macOS, `GM-Notes-<version>-Mac.dmg` runs on Apple Silicon and Intel Macs. It's signed
  ad hoc, not by an Apple Developer ID, so the first start says Apple couldn't verify it: click *Done*, then
  *Open Anyway* in System Settings → Privacy & Security (once). A bar says when a new version is out.
  On Android, open `GM-Notes-<version>-Android.apk` on the phone.
- **First start:** choose a folder. An empty one gets a new world, starting either with the SRD 5.2.1 content (spells,
  feats, species, backgrounds, tools, the dropdown lists and a standard calendar; shown as *D&D 5e*), empty, or from
  an exported world file. Then pick *I'm the DM* or *I'm a player* (⚙ → *DM mode* switches later).
- **Several worlds:** the world's name at the top left switches between them, makes new ones or opens another
  folder. Every world has a permanent ID; a copied folder can become a separate world or count as the same one moved.
- **Renamed:** GM Notes used to be DnDesk. Its settings carry over, and the file names (`dndesk.sqlite`,
  `.dndesk.json`) stay, so old worlds, backups and exports keep working.

### Writing the world

- **Entries** of many types (NPCs, places, organizations, items, spells, creatures, sessions, notes…), with fields
  from the schema and Markdown text. `[[` links another entry, pictures can be pasted or dropped, and 🔒 *Secret*
  marks GM-only text. Relations (membership, family, home…) show on both ends.
- The text reads as it will while you write it: headings at their size, bold, links by their name. The marks (`#`, `**`,
  `[[ ]]`) come back where the cursor is. Sections fold at their headings, in writing and in reading alike.
- **Keys:** **E** edits, **Esc** / *Done* goes back, **Ctrl K** searches names, aliases and text, **Ctrl S** saves
  at once (it also saves by itself). ← and Alt+← / Alt+→ move through history.
- **Dropdowns** come from lists kept with the world (Archive → Lists): rename, reorder, add, remove. Entries point at
  an option, so a rename shows everywhere; options in use, or that the app relies on (🔒), can't be removed.
- **Sessions** follow their number; a new one starts with the last one's headings and open checklist items. Each has a log for
  notes during play: a box on the left of its page to type in at once, with `[[` links and `++` music, there while the
  page is read and put away while its text is written. The log is the GM's: not shown in player mode, not shared.
  Checklists (`- [ ]`) can be ticked right on the page.
- **🕘 History** keeps an entry's earlier versions (one per 10 minutes, the last 40) and can go back to one.
- **Maps:** a place's map has pins for the places in it. Set a scale, measure routes of several legs with travel time
  and arrival date at a pace or vehicle of your choice, and save named routes.
- **Calendar:** your own months, leap rule, weekdays, moons, eras and holidays; dates follow when months move.
- **Cards:** spells and items print as poker-size cards (nine to a page, PDF), one at a time or every row of a filtered
  table, styled to taste. GM-only text is never printed.
- **Theme:** colours, plus heading and text fonts, including fonts that ship with the app.

### DM mode and player mode

*DM mode* (the GM's view) shows everything. Player mode is for a player's copy: a Character menu, the shared world, their own notes,
characters and NPCs; the Archive, combat, encounters and GM-only text are hidden. The mode is saved with the world.

### Characters

A player character's page is its sheet for play; ✎ Edit builds it.

- **Creation wizard:** *New character…* walks through class and level (any level, with subclass), species and
  background with their choices, ability scores (standard array, point buy or typed, plus the species', the
  background's or a custom bonus), proficiencies and languages, feats at their levels, hit points (average or typed
  rolls), starting equipment (an option of the class and the background's items or gold), spells (cantrips, prepared
  spells and a wizard's spellbook, counted by the rules), and name, looks and story. Steps can be taken in any order
  and say what's still open; the summary makes the character with sheet, inventory and spellbook filled in. The
  twelve SRD classes bring their rules (`app/src/classRules.ts`); another class is filled in by hand. A *Class
  features* step shows what the class and subclass give at that level and takes their choices. *Make a blank one
  instead* skips the wizard.
- **Class features:** a Class entry (Archive → Classes, one per class of the Classes list) and each subclass have
  *Features*, edited like species traits, each from a level in that class. The sheet's **Features & traits** card lists
  everything in one place: the class features the character has (by level), then the species' and background's traits,
  the Origin feat, what's typed on the sheet and what the gear adds, each tagged with its source and folded to a line
  (the text a click away). In play it lists only what's used or read there: a feature that just gives proficiencies,
  spells or numbers the sheet already shows is left out (a feature's *On the sheet* setting can say otherwise), and
  picked invocations, Metamagic options or Fighting Style feats are lines of their own. Choices and proficiency swaps are
  made on the character's Edit page (*Choices from classes, species and background*); the card links there while one is
  open. Lines have use pips (or − / ＋ for a pool such as Lay
  on Hands), scaling values (Rage Damage, Sneak Attack, Martial Arts die), and choices: Fighting Style feats,
  Expertise (which then counts double), weapons to master, options such as Metamagic or Eldritch Invocations, skills
  and languages, with counts that grow by level. Effects (Fast Movement, Danger Sense, Primal Champion…) and
  always-prepared spells (Life Domain, Fiend…) count like the species'. Later features are listed underneath.

- **Built from:** classes (multiclassing, with subclasses), ability scores, proficiencies picked from the same lists
  items use, species, background, money, speed and features.
- **Worked out:** modifiers, proficiency bonus, saves, skills, passive Perception, AC from the armor worn, an attack
  line per weapon (⚠ without proficiency), spell save DC and attack, hit dice per die size, and spell slots from the
  class levels (multiclass table, pact slots, Mystic Arcanum).
- **Play:** damage and healing, temporary HP, rests, inspiration, an inventory with drag and drop onto *Equipped*
  (armor, weapons, attunement slots; with the Ruleset's gear slots, one item per hand, body, head, cloak, hands and
  feet, swapped by dropping onto a slot), and a treasury for what's kept elsewhere, with coins of its own. A number that changes glows for a moment: green up, red down.
- **Gear effects:** what an item does while worn, wielded or attuned: AC, ability scores (added, raised to or forced
  to a value), saves, attack and damage, spell attack and DC, skills, advantage, extra damage, speed, initiative, max
  HP, resistances, condition immunities, senses, features. Changed numbers get a ✦ and say where they come from.
  Items can also give spells with charges, and have requirements (scores, classes, species, skills) that are checked
  when equipping.
- **Species and backgrounds:** set up by the GM, picked on the character. Their traits carry effects, proficiencies
  and languages, spells, uses per rest and choices the player makes on the sheet (a lineage, skills, a tool); a
  subrace adds its main race's traits. The Races list shows subraces under their race (▾/▸ folds them), a race's
  page lists its subraces with their bonuses and traits, and the creation wizard asks for the race, then the subrace. Every granted proficiency can be swapped by the player. Ability score bonuses
  (fixed, picks, alternatives, a cap) and a background's starting equipment are stored as data and only handed out by
  the creation wizard.
- **The current character** (☆ on a sheet) is the one the Spellbook (spells, slots, prepared spells, spells from items
  and species) and the Workbench (recipes, tools, the ingredient pouch; crafting takes and gives items) are about.
- **Combat:** the initiative tracker takes AC, initiative and HP from the sheets, tracks conditions with rounds left,
  concentration checks and death saves.

**How items match proficiencies:** a weapon by its category or base weapon, armor by its type (clothing needs
none), and a Tool item *is* the tool; a recipe's *Crafted with* names it.

### Music

- Sessions and encounters keep a list of music links (YouTube or any web page), each with a name if you like. An
  encounter's are beside the fight in Combat too. They're the GM's: hidden in player mode.
- In any text, `++` adds a music link as `[[` links an entry: paste an address or pick one the world already has. It's
  kept as `++https://…|Tavern++`. In a text players get, they can see it and open it.
- **Watch2Gether (optional):** ⚙ → *Watch2Gether…* takes your w2g.tv account's API key and your room's link. A click on a
  music link then plays it in the room, and + puts it on the room's playlist. Without a key they're plain links. The key
  stays on this device (never in the world or its backups). Pausing, looping and the volume are done in the room.

### Sharing with players

- **Live on your network:** ⚙ → *Share with players…* → *Start hosting*. Players find the session by themselves (or
  type the address) and enter the world's code once; *New code* drops everyone. *Send now* sends to everyone
  connected. Five wrong codes lock a computer out for five minutes. Allow GM Notes on private networks when Windows
  asks.
- **Through a shared folder** (e.g. a Google Drive folder shared as *Viewer*): *Publish now* writes the world there,
  pictures named by their content so only changes sync. Joined worlds check on start and every 5 minutes.
- **Joining:** the world list has *Join a live session…* and *Join a shared world…*; a world can use both.
- **The board** (live sessions only): *On the board* in a shop's section shows it on everyone's Home. Players see the
  shop without GM-only items beside their inventory and buy one at a time; they sell what the shop's *Buys* names, at
  value ÷ markup, never more than the shop charges. Your app does each sale, with a note and Undo; *Take down* ends it.
- **What goes out:** entries marked *Known to players* without GM-only text, the lists, the calendar and today's
  date; never characters, campaigns, sessions or encounters (creatures go when known to players, e.g. companions).
  Nothing comes back. Shared entries are
  read-only for players, who keep their own notes on them; their own entries are never touched by an update.
- **Files:** ⇩ *Export* sends one entry with what it points at, ⚙ → *Export the world…* everything; ⚙ → *Import from a
  file…* shows what's new and updated before bringing it in. GM-only text and hidden entries are opt-in or opt-out.

### TaleSpire

The desktop app on Windows (TaleSpire runs nowhere else) can show GM Notes in a panel inside
[TaleSpire](https://talespire.com), on the same computer:

- **Setting it up:** ⚙ → *TaleSpire panel…* → *Add to TaleSpire* (TaleSpire must have run once). GM Notes downloads
  its Symbiote for its own version from the GitHub releases (or the latest release's) and adds it to TaleSpire; after
  GM Notes updates, it brings the Symbiote to the new version by itself on start. In TaleSpire, switch Symbiotes on in
  its settings, open the Symbiotes panel and pick *GM Notes*. It only works while GM Notes runs with the panel switched
  on; otherwise the panel says so, with *Try again*.
- **What it shows:** the combat tracker in GM mode, the current character's sheet in player mode. The GM runs the
  fight there as in GM Notes (HP, AC, conditions, turns); the rest of the world is read-only. The player plays their
  character there as on its page: HP, conditions, spell slots and casting, uses and rests, inventory and money. GM
  Notes saves each change; building (Edit, level up) stays in GM Notes. It follows each save in GM Notes, and goes
  back to the tracker or the sheet when GM Notes switches mode.
- **The fight:** select a mini on TaleSpire's board, then right-click its fighter in the tracker (in GM Notes or in
  the panel) and *Link* it; a player character keeps its mini from fight to fight. The same right-click menu ticks a
  fighter's *Conditions*. Then the tracker's turn follows TaleSpire's by itself (starting the fight when TaleSpire's
  initiative starts); an enemy whose mini is killed in TaleSpire leaves the fight (with Undo). When a linked
  enemy's HP in TaleSpire differs, its card in GM Notes offers it (*TaleSpire: 22 / 111 HP*); a click applies it. A
  fighter named like exactly one mini follows without linking.
  TaleSpire can't be told anything back.
- **Safety:** only this computer can reach the panel (127.0.0.1, port 47120 or the next free one), with a key GM
  Notes makes; *Make a new key* shuts out the old one (add it to TaleSpire again). The panel changes nothing itself:
  GM Notes takes in a fighter's mini link, in the GM's world the fight (and the party characters in it), and in a
  player's world their current character only, each merged with what changed in GM Notes meanwhile.

### Your data

| Path | What |
| --- | --- |
| `data/dndesk.sqlite` | the world: entries, relations, settings, play state and earlier versions |
| `data/images/`, `data/files/` | pictures and attached files |
| `data/backups/` | automatic copies (`dndesk-<date>.sqlite`), at most one per 10 minutes |

- **Backups:** automatic ones are kept for 2 hours, then hourly for 2 days, daily for 2 months and monthly for good.
  ⚙ → *Data & backups* restores one (saving the current state first), brings back deleted entries and makes a full
  copy to a folder of your choice (the ⚙ gets a dot after a week without one).
- **Data check:** each opening checks fields, links and relations, and lists problems without changing anything.
  Imported files are checked too.
- **Safe saving:** only changes are written, in one transaction. The database refuses malformed data, a save never
  overwrites changes made elsewhere without asking, more than 10 deletions in one save are refused, and data from a
  newer app version opens read-only.

## Developing it

The source is in `app/` (Vue 3 + TypeScript + Vite; the desktop shell is Electron). `data/` isn't in git; the backups
protect it.

```bash
cd app
npm install
npm run dev        # the pages in a browser at http://localhost:5199, on ../data/dndesk.sqlite; add ?write to save
npm run build      # type-check and build into dist/
npm run desktop    # build and open the desktop app
npm run dist       # Windows installer, into %LOCALAPPDATA%\GM-Notes-build
npm run seed       # rebuild the starting world from ../data (or a folder given after it)
npm test           # run the tests in tests/ (one alone: npx jiti tests/<file>)
npm run check:templates  # components used in a template but not imported
```

- **Where things are:** `app/src` is in folders by feature; `CLAUDE.md` has the map and the shared components to reuse.
- **Schema:** `app/src/model/schema.ts` describes every entry type and its fields; forms, pages, the data check
  (`data/validate.ts`) and the field types (`EntryFields`, `byKey`) all come from it. Adding a field there is enough.
- **Data versions:** changes to the data's shape are steps in `upgrade()` in `app/src/data/migrations.ts`; each raises
  `version` once, and `DATA_VERSION` must match the last.
- **The TaleSpire Symbiote** (`app/symbiote/`): its start page and `build.cjs`, which makes
  `GM-Notes-TaleSpire-Symbiote.json` for each release; not part of the installed app (`electron/talespireInstall.cjs`
  downloads it).
- **Desktop shell** (`app/electron/`): `main.cjs` (window, data folder, updates, live sessions in `live.cjs`),
  `db.cjs` (the database on Node's built-in `node:sqlite`, transactions, history), `preload.cjs` (the only bridge the
  pages get).
- **The starting world** (`app/src/seed/world.json`) holds the dropdown lists, a Gregorian calendar, and only what may
  be published: the SRD 5.2.1 spells and feats (`app/scripts/srd-5.2.1.json` where your world lacks them), species
  (`srd-species.json`), backgrounds and their tools (`srd-backgrounds.json`), the twelve classes and their SRD subclasses with their
  features (`srd-classes.json`, from the SRD PDF's text), the SRD's weapons, armor, musical instruments and the gear its
  starting kits name (`srd-equipment.json`), and Tool items with facts but no text. Its dropdown lists hold the standard
  options only. `npm run seed` reads the world GM Notes has open (or the folder given).
  Homebrew stays in your world. The SRD 5.2.1 monsters (`app/src/seed/srd-monsters.json`, read from the SRD's text) are
  loaded when a creature names one to start from.
- **FAT32 / exFAT drives:** git may need `git config --global --add safe.directory <folder>`, and `npm run dist`
  builds on the local disk because the packager needs finer file times.

**Releasing:** first review the code that goes out: everything since the last version's tag
(`git diff v1.2.2..beta`, or a `/code-review` of the branch), and fix what it finds. Then raise `version` in
`app/package.json`, commit, tag (`v1.2.3`) and push both.
`.github/workflows/release.yml` builds the Windows installer, the universal Mac `.dmg`/`.zip` and the signed Android APK
(when the signing secrets are set; see CLAUDE.md, "The Android app"), uploads them
into a draft release and publishes it once all of them are there (a missing one fails the run and leaves the draft),
which is where the apps look for updates. A tag uses the workflow as it was in that commit.

## Credits

- **Fonts:** Cinzel, EB Garamond, Cormorant Garamond, IM Fell English, Uncial Antiqua, MedievalSharp, Almendra, Alegreya, Crimson Pro, Lora and Atkinson Hyperlegible, each under the [SIL Open Font License 1.1](https://openfontlicense.org), from Google Fonts. They're in `app/src/fonts/`, each with its licence (OFL.txt), latin characters only.
- **Spells, feats, species, backgrounds, classes, subclasses, equipment and monsters from the SRD:** this work includes material from the System Reference Document 5.2.1 ("SRD 5.2.1") by Wizards of the Coast LLC, available at https://www.dndbeyond.com/srd. The SRD 5.2.1 is licensed under the Creative Commons Attribution 4.0 International License, available at https://creativecommons.org/licenses/by/4.0/legalcode. Those entries end with a *Source* line; the same credit is on the Data page.
- **Class icons:** [game-icons.net](https://game-icons.net) by Lorc, Delapouite and the other game-icons.net artists, under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). The chosen icons (tinker, battle-axe, lyre, holy-symbol, oak-leaf, crossed-swords, fist, templar-shield, bow-arrow, cloak-dagger, magic-swirl, warlock-eye, spell-book) are in `app/src/icons/classes.ts`, taken from the `@iconify-json/game-icons` package. The same credit is on the Data page.
- **Menu and page icons:** also [game-icons.net](https://game-icons.net), same artists and licence: world, sands-of-time, calendar, sword-clash, family-tree, enlightenment, magic-palm, level-three, cauldron, scroll-quill, herbs-bundle, round-bottom-flask, tied-scroll, broadsword, breastplate, toolbox, backpack, checklist; and for buttons and headings backward-time, rolling-dices, desk, round-star, checked-shield, skull-crossed-bones, plain-dagger, treasure-map, save, palette, measure-tape, scales, pin, coffee-cup, night-sleep, hazard-sign, cog, save-arrow, paper-arrow, share, cloud-download, upgrade, padlock, party-popper, crown, family-tree, linked-rings, mona-lisa, lightning-arc, house, world, moon. They're in `app/src/icons/ui.ts`. The calendar's moon phases are drawn by the app (`MoonPhase.vue`).
- **Entry type icons:** also [game-icons.net](https://game-icons.net), same artists and licence: person, character, vertical-banner, position-marker, elf-ear, backpack, swords-emblem, angel-wings, spiked-dragon-head, swap-bag, sparkles, laurels, scroll-unfurled, hourglass, rolling-dices, campfire, crossed-sabres, quill-ink, notebook. They're in `app/src/icons/types.ts`.
- **Condition icons:** also [game-icons.net](https://game-icons.net), same artists and licence: blindfold, charm, hearing-disabled, tired-eye, terror, grab, knockout, invisible, frozen-body, stone-bust, poison-bottle, half-body-crawling, manacles, knocked-out-stars, sleepy, concentration-orb; and for conditions a preset adds flame, virus, bleeding-wound, cursed-star, snowflake-2, snail, silenced, night-sleep, uncertainty, spiked-halo, sprint, enrage, hooded-figure, feathered-wing, magic-shield, regeneration, inspiration, transform, water-drop, on-target, knife-fork, beer-stein, ghost. They're in `app/src/icons/conditions.ts`, and show on combat cards, the initiative strip, statblock condition immunities and item immunities.
