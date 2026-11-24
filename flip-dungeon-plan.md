# Flip Dungeon — Design & Development Plan

> **For the coding agent (opencode):** This document is the single source of truth for the project. Build it **milestone by milestone, in order**. At the end of each milestone, make sure `npm run test` and `npm run build` pass and every acceptance criterion is met before moving on. Do not add dependencies beyond those listed in §6 without a clear reason. Keep all game logic pure and separate from the UI (see §7).

---

## 1. Pitch

**Minesweeper meets a dungeon crawl.** Each floor is a grid of face-down tiles. Tap a tile to flip it: you might find gold, a potion, a shield, a monster, or the stairs down. Revealed tiles show a number — the **total power of monsters in the 8 surrounding tiles** — so you can deduce where danger hides. Fight what you must, grab what you can, find the stairs, and go deeper. Reach floor 10 and slay the Dragon to win.

- **Platform:** Web browser — mobile (portrait, touch) and desktop (mouse/keyboard). One codebase.
- **Session length:** 1–3 minutes per floor, ~20–30 minutes per full run.
- **Tone:** Light, cozy, slightly cheeky. Simple clean visuals.

---

## 2. Core Rules

### 2.1 The board

- Each floor is a rectangular grid of tiles (size per floor in §4.2).
- Every tile has exactly one **content**: `empty`, `monster`, `item`, or `stairs`.
- Each tile starts **hidden**. Hidden tiles can be **marked** by the player (a note only, like Minesweeper).
- Every tile has a precomputed **adjacent power**: the sum of the `power` of all monsters in its 8 neighbours (static, computed at generation; it does not change when monsters die).
- The HUD shows a **monster legend** for the current floor: one compact entry per monster type present, with its power and how many are still undefeated — e.g. `🐀×4 ·1 🦇×2 ·2`. Types with none left stay listed (faded, `×0`) so the numbers remain readable.
- First-time players see a **dismissible hint** explaining the adjacency numbers ("Numbers show the total power of nearby monsters. Rats = 1, Bats = 2…"). It is shown once; dismissing it is remembered in settings.

### 2.2 Revealing tiles

- Tapping a **hidden, unmarked** tile reveals it.
- Tapping a **marked** tile does nothing (protects against mis-taps). The player must clear the mark first.
- **First reveal of each floor is always safe:** the board is generated _after_ the first tap, guaranteeing that the tapped tile is `empty` and none of its 8 neighbours contain a monster (so it has adjacent power 0 and cascades).
- **Cascade (flood fill):** if a revealed tile is `empty` with adjacent power `0`, automatically reveal all its unmarked hidden neighbours, recursively continuing through further `empty`/`0` tiles. Cascades can reveal items and stairs (they are revealed, not collected). Cascades never reveal monsters (guaranteed by the 0 rule).
- Revealed deduction numbers are full-size and colour-coded in the centre (blank when 0), except on uncollected items, live monsters and stairs, which keep their icon centred and show the number as a larger, high-contrast corner badge (about 40% of the main number size, minimum 12px).
- A collected item tile renders exactly like an empty tile (no icon or tint). On a defeated monster the monster emoji sits full-size and faded (greyscale, ~28% opacity) behind the number, which stays full-size, colour-coded and centred (hidden when 0).
- Accessibility labels include the deduction number, e.g. "Empty, 4 nearby power" or "Defeated bat, 10 nearby power".

### 2.3 Monsters & combat

- When a player **directly reveals a monster**, combat happens immediately:
  - Player takes `monster.power` damage. Shield points absorb up to the remaining shield first (`min(shield, damage)`) and are used up; any remainder is subtracted from HP.
  - The monster is defeated. Player gains XP equal to `monster.power`.
  - The tile becomes a **defeated** tile (shows bones / a faded monster) and still displays its own adjacent-power number.
- If HP reaches 0 → **Game Over**.
- Shield is a consumable pool: it carries between fights and floors and does not regenerate.
- A killing blow ends the run before rewards: the monster still counts as slain, but no XP is awarded and a level-up cannot revive the player.
- Monsters revealed _without_ combat (by a Scroll of Sight, §2.5) stay **alive and revealed**. Tapping a revealed live monster starts combat with the same rule. This lets players come back once they're stronger.
- **Boss fights:** the Normal/Hard Dragon and the Hell Hydra body have boss HP. The first tap reveals the boss; every later tap is an exchange: the player deals damage equal to their level, then the boss deals its power (shield first). Damage persists on the boss, and a boss HP bar is shown while it is revealed. The counterattack still happens on the killing blow; if the player dies, the run ends immediately. Easy keeps the one-hit Dragon.
- **Hard — the Dragon is awake:** once the Dragon is revealed, every other tile reveal costs 1 HP (shield first) until it is slain. A clear “The Dragon is awake 🔥” indicator sits in the boss panel.
- **Hell — the Hydra:** a body tile plus four head tiles replace the Dragon. Heads are hidden monsters, count toward adjacent numbers, appear in the legend, and start at 0 power. Each head slain gives +1 power to every remaining head (1/2/3). The body cannot be fought until every head is dead (“Its heads protect it”); then it fights like the Dragon with its own boss HP. The body leaves the chest.

### 2.4 Items

Revealed items are **not** collected automatically — the player taps a revealed item to pick it up. (This allows strategy, e.g. leaving a potion until it's needed.)

| Item            | Effect                                                                                                                                          |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Gold            | +1 to +3 gold (rolled at generation); not generated once no shop remains                                                                        |
| Potion          | Heal 4 HP (not above max)                                                                                                                       |
| Shield          | +3 shield points (max 6; if at max, converts to +3 gold)                                                                                        |
| Scroll of Sight | Added to inventory. When used: player taps a tile, revealing the 3×3 area centred on it **safely** (no combat; monsters stay alive and visible) |
| Heart           | +2 max HP and +2 HP (rare)                                                                                                                      |

Tapping a potion while at full HP does nothing: it stays on the board and is not consumed.

Scrolls have a difficulty carry cap (Easy/Normal 3, Hard 2, Hell 1). A scroll at the cap cannot be picked up; it converts to +2 gold instead. The shop disables its scroll offer at the cap.

**Final-floor economy:** once no shop remains in the run (currently floor 10), gold is pointless. Final-floor boards generate no gold tiles (those positions stay empty), the clear bonus is skipped, and a scroll at the carry cap stays on the board instead of converting to +2 gold. The rule is driven by "does any shop remain?" rather than hardcoding floor 10.

### 2.5 Using a scroll

- An inventory button shows scroll count. Tapping it enters **scroll targeting mode** (clear visual state, cancel button). The next tile tap applies the scroll. Cascades still apply from every revealed `0` empty tile in the area.
- The scroll reveals marked tiles too, clearing the mark; marks only protect against ordinary taps and cascades.
- The scroll is only consumed when its 3×3 area contains at least one hidden tile. Otherwise targeting mode stays active and the player is told "Nothing hidden there".

### 2.6 Stairs & floor progression

- Revealing the stairs shows them. Tapping revealed stairs → confirm dialog ("Descend to floor N+1?") → **floor summary + shop** screen (§2.8) → next floor.
- The floor summary always appears. Shop offers appear only when the difficulty schedules a shop after that floor (Easy/Normal every floor, Hard 3/6/9, Hell 5/8/9); otherwise the screen has a Continue button only.
- **Clear bonus:** if every non-monster tile is revealed when descending, award +5 gold (scaled by the difficulty gold multiplier) and show "Floor cleared!". Monsters — hidden, marked, alive or defeated — never block the bonus, and items only need to be revealed, not collected. The bonus is skipped when no shop remains in the run.
- Descending requires the stairs to be revealed; floor 10 has no stairs.

### 2.7 XP and levelling

- XP needed for next level = `5 × currentLevel` (L1→2: 5 XP, L2→3: 10 XP, ...). XP carries over.
- On level up: +2 max HP and heal 4 HP (not a full heal). Show a short celebratory animation.

### 2.8 Shop (between floors)

A compact screen with the floor summary at the top, 3–4 offers and a "To floor N+1" button. Each offer can be bought once per visit; offers that would have no effect (potion at full HP, shield at 6) are disabled rather than wasting gold.

| Offer                    | Price   |
| ------------------------ | ------- |
| Potion (heal 4 now)      | 3 gold  |
| Scroll of Sight          | 5 gold  |
| +3 Shield (max 6)        | 8 gold  |
| +3 Max HP (also heals 3) | 10 gold |

All prices and amounts live in `SHOP` / `ITEM_RULES` in `src/config.ts`; prices are multiplied by the difficulty's shop price multiplier and rounded. The shop sets the run status to `shop`; `leaveShop` starts the next floor. The scroll offer is disabled at the scroll carry cap. Each Max HP purchase in a run raises the next Max HP price by a flat +4 (`SHOP.maxHpPriceStep`).

### 2.9 Win / lose

- **Win:** floor 10 contains the **Dragon** (base power 9, overridden per difficulty in §4.4) and the stairs are replaced by a treasure chest that only appears after the Dragon is defeated, on the tile where it fell. Defeating the Dragon puts a revealed chest there; tapping it wins the run.
- Winning a difficulty unlocks the next one (Normal → Hard, Hard → Hell) and records that difficulty's best result.
- **Lose:** HP reaches 0. Show the run summary: floor reached, level, gold left, gold earned/spent, monsters slain, tiles revealed and cause of death.

### 2.10 Marking (flags with monster values)

- A hidden tile can hold a **mark**: `null`, `'unknown'`, or a `MonsterId` present on the floor. Marked tiles behave like Minesweeper flags: taps are ignored, cascades skip them, and a Scroll of Sight reveals them and clears the mark. Marks are part of the run state and are saved with the run.
- **Mark picker:** long-press (~400 ms, light haptic if available), right-click, or a tap in **Flag mode** opens a popover anchored to the tile. It offers 🚩 unknown, one button per monster type on the current floor (emoji + power, in legend order), and ✕ clear. Buttons are at least 44×44 px, the current mark is highlighted, and the popover is clamped fully on screen. It closes on an outside tap or Escape. The right-click that opens it never applies an option on release.
- **Native context menu:** while the game screen is mounted, `contextmenu` is prevented at the document level so it cannot cover the picker, the HUD, the shop or the settings menu. The title screen has no `.game` root, so it keeps the normal browser menu for copyable text.
- **Desktop shortcuts:** with a tile hovered or keyboard-focused, keys 1–9 set the monster with that power (if present on the floor), F sets unknown, and 0 or Backspace clears.
- **Rendering:** a monster mark keeps the hidden-tile background, shows the monster emoji faded, its power as a large number in the mark colour, and a small 🚩 in the corner. An unknown mark looks like the old flag. ARIA labels read "Hidden tile, marked as Ghost, power 5" or "Hidden tile, flagged".
- **Legend:** append `(n marked)` per type and highlight a type when more are marked than remain (a wrong-mark warning).
- **Remaining-power assist (setting, off by default):** when on, every revealed number shows its adjacent power minus adjacent revealed monsters (alive or defeated) and adjacent monster marks. At 0 the number dims; a negative result is shown in red. The toggle now lives in the ⚙️ settings menu and is saved in settings.
- Flag mode and scroll targeting are mutually exclusive: enabling one cancels the other.

---

## 3. Player Starting Stats

| Stat        | Start                         |
| ----------- | ----------------------------- |
| HP / Max HP | 10 / 10 (Hard and Hell 8 / 8) |
| Shield      | 0                             |
| Level       | 1                             |
| XP          | 0                             |
| Gold        | 0                             |
| Scrolls     | 1                             |

Add §4.4's other modifiers (Dragon power, gold, potions, shops, scroll cap, level-up heal) on top of these stats.

---

## 4. Content & Balance (all values go in `src/config.ts`)

### 4.1 Monsters

| Power | Name                                              | Placeholder art |
| ----- | ------------------------------------------------- | --------------- |
| 1     | Rat                                               | 🐀              |
| 2     | Bat                                               | 🦇              |
| 3     | Skeleton                                          | 💀              |
| 4     | Goblin                                            | 👺              |
| 5     | Ghost                                             | 👻              |
| 6     | Ogre                                              | 👹              |
| 0*    | Hydra Head (Hell; enrages +1 per head slain)      | 🐍              |
| 2*    | Hydra Body (Hell; boss HP 14)                     | 🐲              |
| 9     | Dragon (Easy 12, Normal 6, Hard 3; boss HP 20/25) | 🐉              |

\* Hydra values are Hell-only; the body also has a multi-turn boss HP bar.

### 4.2 Floor table (hand-designed, guardrail-checked)

| Floor | Grid (cols×rows) | Monsters (power×count)       | Gold | Potions | Shield | Scrolls | Hearts |
| ----- | ---------------- | ---------------------------- | ---- | ------- | ------ | ------- | ------ |
| 1     | 6×8              | 1×5, 2×1, 3×1                | 4    | 1       | 0      | 1       | 0      |
| 2     | 6×8              | 1×5, 2×3, 3×1                | 4    | 1       | 1      | 0       | 0      |
| 3     | 6×8              | 1×3, 2×2, 3×2, 4×2           | 5    | 1       | 0      | 1       | 1      |
| 4     | 7×9              | 1×2, 2×4, 3×3, 4×2, 5×1      | 5    | 2       | 1      | 0       | 0      |
| 5     | 7×9              | 2×4, 3×4, 4×3, 5×2           | 6    | 2       | 0      | 1       | 1      |
| 6     | 7×9              | 2×3, 3×4, 4×4, 5×2, 6×1      | 6    | 2       | 1      | 0       | 0      |
| 7     | 7×9              | 2×3, 3×4, 4×4, 5×3, 6×1      | 6    | 2       | 0      | 1       | 1      |
| 8     | 7×10             | 2×3, 3×4, 4×4, 5×4, 6×2      | 7    | 2       | 1      | 0       | 0      |
| 9     | 7×10             | 3×4, 4×5, 5×5, 6×3           | 7    | 3       | 0      | 1       | 1      |
| 10    | 7×10             | 3×4, 4×4, 5×4, 6×5, Dragon×1 | 8    | 3       | 0      | 1       | 0      |

Every floor 1–9 has exactly one stairs tile. Floor 10 has no stairs; the chest appears where the Dragon was after it is defeated.

This is the hand-designed table with only the ±1 count changes needed to satisfy the hard guardrails: floor 1 bat 2→1 plus a skeleton (three types), floor 2 rat 4→5 (keeps the 1.6× chain), and floor 3 bat 3→2 / goblin 1→2 (power 21, so floor 3→4 is 1.52×). The original table had two monster types on floor 1 and a 1.68× power jump at floor 3→4.

Density runs 14.6% → 25.7% and total monster power 10 → 87. The base table's hard guardrails still pass. Difficulty-specific targets and final sim results are in §4.4; soft targets remain INFO.

### 4.3 Generation rules

1. Wait for the player's first tap on the floor (tile `start`).
2. Mark `start` and its neighbours as **safe zone** (no monsters; `start` itself must be `empty`).
3. Place monsters randomly outside the safe zone.
4. Place the stairs randomly outside the safe zone, and **not** adjacent to `start`.
5. Place items randomly on remaining free tiles (allowed in the safe zone except `start`).
6. Fill the rest with `empty`. Compute adjacent power for every tile.
7. Reveal `start` (triggers the cascade).

Use a **seeded PRNG** (e.g. mulberry32) so runs are reproducible from a seed. Store the seed in the state. A run seed derives per-floor seeds (`runSeed + floor`).

### 4.4 Difficulty presets (final, tuned)

Difficulty is a set of modifiers applied on top of the base floor table (§4.2), not a separate table.

| Modifier                   | Easy | Normal                        | Hard         | Hell           |
| -------------------------- | ---- | ----------------------------- | ------------ | -------------- |
| Shops after floors         | all  | all                           | 3, 6, 9      | 5, 8, 9        |
| Gold multiplier            | 1    | 0.75                          | 0.45         | 0.5            |
| Shop price multiplier      | 1    | 1.25                          | 1.4          | 1.45           |
| Board potions              | base | base                          | half (min 0) | base           |
| Scroll carry cap           | 3    | 3                             | 2            | 1              |
| Board scrolls              | base | base                          | base         | 0              |
| Extra monsters             | 0    | +1 weakest type on floors 1–3 | +15%         | +25%           |
| Level-up heal              | 4    | 4                             | 4            | 2              |
| Starting HP                | 10   | 10                            | 8            | 8              |
| Dragon power               | 12   | 6                             | 3            | —              |
| Dragon boss HP             | —    | 20                            | 25           | —              |
| Hydra head power           | —    | —                             | —            | 0 (then 1/2/3) |
| Hydra body power / boss HP | —    | —                             | —            | 2 / 14         |

- Gold income is `round(base × multiplier)` (board gold, clear bonus and shield overflow). Shop prices are `max(1, round(base × price multiplier))`.
- Hard/Hell extra monsters: `round(total × pct)` extra, spread one at a time across the monster types present in table order.
- Scrolls beyond the cap cannot be bought (disabled with "At scroll cap") or picked up; a board scroll at the cap converts to +2 gold, except on floors with no shop later, where it stays on the board.
- Every floor shows the floor summary. The shop section only appears on scheduled floors; otherwise the screen has a Continue button and no offers.
- **Tuning note:** the first run of the requested presets gave Easy 99.7%, Normal 99.6%, Hard 99.6%, Hell 0.0%. Hard was far too easy and Hell was unwinnable (the oracle reached floor 10 in every mode but could not beat the Dragon). Only preset modifiers were changed: Hard went from 0.6 gold / 1.5 prices / −1 potion / 3 heal / 10 HP / 18 Dragon to 0.45 / 1.4 / half potions / 4 heal / 8 HP / 15 Dragon; Hell went from one shop / 1.5 prices / half potions / 8 HP / 22 Dragon to shops 5/8/9 / 1.45 prices / base potions / 8 HP / 25 Dragon. The base floor table is unchanged.
- **Final sim (1,000 seeded runs per bot per mode, after final-floor gold changes):** Easy 99.7%, Normal 99.5%, Hard 61.4%, Hell 49.7% oracle chest wins; blind median floor 6/6/4/3; oracle floors 8–10 HP loss 36.4/48.7/28.8/48.9%; oracle fought 57.3/55.2/30.5/38.4%. All difficulty targets are INFO and met, including strict win-rate ordering.

### 4.5 Boss fights (post-M4)

- **Easy:** the original one-hit Dragon (power 12) is unchanged.
- **Normal:** Dragon boss HP 20, power 6. The first tap reveals it; subsequent taps are exchanges. The Dragon counterattacks on every exchange, including the killing blow. Boss damage persists across item collection.
- **Hard:** Dragon boss HP 25, power 3. Once revealed, every other tile reveal costs 1 HP (shield first) until it dies. The boss panel shows “The Dragon is awake 🔥”.
- **Hell:** the Hydra body (power 2, boss HP 14) plus four heads (starting power 0, enraging to 1/2/3) replaces the Dragon. Heads count toward the static adjacent numbers and appear in the legend; marks/picker and the remaining-power assist use their current enraged power. The body is locked until all heads are dead, then fights like the Dragon and leaves the chest.
- **Max HP shop:** base price plus a flat +4 for every previous Max HP purchase in the run.
- **Boss HP bar:** shown whenever a revealed living boss has boss HP, including the Hydra body; it also shows remaining heads and the awake warning.

**Initial sim before tuning** (Normal Dragon 20 HP / 15 power, Hard 28 / 15, Hydra 24 HP / head 3 / body 15):

| Mode   | Oracle win | Boss samples | Avg level at boss | Avg HP at boss | Avg exchanges |
| ------ | ---------: | -----------: | ----------------: | -------------: | ------------: |
| Easy   |      99.7% |          997 |               8.0 |           21.1 |           1.0 |
| Normal |       0.0% |          999 |               8.0 |           21.3 |           2.0 |
| Hard   |       0.0% |         1000 |               5.9 |           13.6 |           1.6 |
| Hell   |       0.0% |            0 |                 — |              — |             — |

Only boss HP, boss power and Hydra head/body values were tuned. Final values: Normal Dragon 20 HP / 6 power; Hard 25 HP / 3 power; Hydra body 14 HP / 2 power, heads 0 → 1/2/3.

**Final sim (1,000 seeded runs per bot per mode):** Easy 99.7%, Normal 99.3%, Hard 61.1%, Hell 33.8% oracle wins; all targets met and strictly ordered. Boss metrics:

| Mode   | Oracle win | Boss samples | Avg level at boss | Avg HP at boss | Avg exchanges |
| ------ | ---------: | -----------: | ----------------: | -------------: | ------------: |
| Easy   |      99.7% |          997 |               8.0 |           21.1 |           1.0 |
| Normal |      99.3% |          999 |               8.0 |           21.3 |           3.0 |
| Hard   |      61.1% |         1000 |               5.9 |           13.6 |           5.0 |
| Hell   |      33.8% |          611 |               7.0 |            5.1 |           1.6 |

The oracle retreats to collect potions before/among boss exchanges, uses Scrolls of Sight to reveal hidden potions, and on Hard attacks the awake Dragon before spending more HP on other reveals.

### 4.6 Meta-progression (Phase 1)

Meta-progression is **variety, not raw power**. The difficulty targets in §4.4 are still measured on the baseline Adventurer loadout (no run relics). Relics and classes were tuned until the guardrails in §4.6.3 passed; several signature effects were deliberately flattened by the final tuning because the deterministic Hard boss thresholds amplify small bonuses.

#### 4.6.1 Gems

Gems are persistent and awarded at the end of every run, win or lose:

`max(1, floor((floors completed + fully cleared floors + boss) × difficulty multiplier))`

- Floors completed: `floor - 1` (descended from).
- Fully cleared: descended floors with every non-monster tile revealed, plus the final floor when the win leaves it fully revealed.
- Boss: `+5` when a Dragon/Hydra body was defeated (even on a simultaneous death).
- Difficulty: Easy `×0.5`, Normal `×1`, Hard `×1.5`, Hell `×2`.
- Cursed Idol doubles the run's gems after the difficulty step.

The end screen stores the breakdown in the run save so reopening it cannot award twice. It shows floors completed, cleared floors, boss, difficulty, Cursed Idol, achievement rewards, the run total and a **“New unlock affordable!”** hint.

#### 4.6.2 Relics and classes (spec values)

Relics are offered as 1-of-3 after floors 3 and 6, drawn from the permanently unlocked pool, with Skip. They last for the run. There are **no hidden trade-offs** beyond the ones written here; paid relics still cost gems to add to the pool.

| Relic                | Effect                                               | Unlock |
| -------------------- | ---------------------------------------------------- | ------ |
| Vampire Fang 🦷      | Heal 1 HP per monster slain                          | Free   |
| Lucky Coin 🪙        | +2 gold from every gold pile                         | Free   |
| Iron Skin 🛡️         | +2 shield at the start of each floor (cap applies)   | Free   |
| Scholar’s Quill 🪶   | +25% XP                                              | Free   |
| Seer’s Monocle 🧐    | Reveal one random monster at the start of each floor | 15 💎  |
| Glass Sword 🗡️       | +2 boss damage per exchange, −8 max HP               | 15 💎  |
| Alchemist’s Flask ⚗️ | Potions heal +2; shop potions cost +1                | 15 💎  |
| Miser’s Pouch 👛     | Floor-start shield = gold ÷ 10 (cap applies)         | 15 💎  |
| Bandolier 🎒         | Scroll cap +1, and +1 scroll now                     | 20 💎  |
| Treasure Map 🗺️      | Stairs revealed on floors 1–9, but no clear bonus    | 20 💎  |
| Berserker’s Totem 🪓 | +1 boss damage per 8 missing HP                      | 20 💎  |
| Cursed Idol 🗿       | Double gems this run, all monsters +1 power          | 25 💎  |

Classes are chosen on the title screen before a New Run and persist as the last selection:

| Class         | Effect                                                                   | Unlock |
| ------------- | ------------------------------------------------------------------------ | ------ |
| Adventurer 🧭 | No modifiers                                                             | Free   |
| Knight 🛡️     | Starts with 3 shield, cap +3, +1 shield each floor; shop potions +2 gold | 30 💎  |
| Rogue 🗡️      | Starts with +2 scrolls (cap applies), +50% gold; −3 max HP               | 30 💎  |
| Cleric ✨     | Potions heal +50% (rounded up); −25% XP                                  | 40 💎  |

#### 4.6.3 Achievements

One-time gem rewards, stored with meta and shown in Camp:

- First Steps (reach floor 3) +3
- Dragon Slayer (win Normal) +10
- Into the Fire (win Hard) +15
- Hydra Hunter (win Hell) +25
- Thrifty (win without buying Max HP) +10
- Clean Sweep (fully clear 3 floors in one run) +8
- Light Touch (complete a floor without fighting) +5
- Untouchable (defeat a boss without dropping below 50% HP) +10
- Deep Pockets (hold 100 gold at once) +5
- Curator (unlock 5 relics) +5

On first load of the meta key, existing `flipdungeon.best` data retroactively awards what it proves: First Steps, Dragon Slayer, Into the Fire, Hydra Hunter and Deep Pockets. Existing best results and difficulty unlocks are never wiped.

#### 4.6.4 UI and saves

- **Title:** gem balance, class picker (locked classes show their cost), and a **⛺ Camp** button.
- **Camp:** gem balance and tabs for Relics, Classes and Achievements. Locked items show their cost; unlocks ask for confirmation and use the shared ghost-click guard.
- **Game HUD:** owned relic icons fit in the existing HUD row; hover shows the tooltip and tapping toggles a compact details bubble. The board layout and 44px mobile tiles are unchanged.
- **Floor 3/6 summary:** a click-guarded relic-choice overlay appears before the shop. Leaving the shop is blocked until the offer is chosen or skipped.
- **How to Play:** a fifth line explains gems and Camp.
- **Storage:** `flipdungeon.meta` (versioned) holds gems, unlocked relics/classes, achievements and the selected class. `SAVE_VERSION` is now 6; v5 run saves are migrated with Adventurer/no relics/zeroed new counters. The best/unlocks keys are untouched.
- **Dev:** `?gems=500` adds test gems; `?unlockAll=1` still unlocks difficulties.

#### 4.6.5 Sim reporting (1,000 runs)

The class/relic win-rate guardrails were removed because Hard sits on a boss-exchange threshold: small combat/economy effects jump win rate from ~0 to +38pp. The sim now reports **boss margin** alongside win rate:

- Boss margin = `(HP + shield) / max HP` immediately after the boss chest appears, as a percentage. A loss counts as 0. Example: 10 HP + 3 shield at 20 max HP = 65%.
- For every class and relic, per difficulty, the sim reports the win rate and the **paired average and median margin change** versus the no-relic Adventurer baseline (same seeds).
- Difficulty targets on the baseline loadout remain Easy 99.7%, Normal 99.3%, Hard 61.1%, Hell 33.8% — all met and strictly ordered.
- Everything unlocked (best class Cleric, oracle picks two relics): Easy 99.7%, Normal 99.7%, Hard 99.5%, Hell 98.7%; average margins 55.4/50.7/35.1/38.5 vs baseline 37.4/18.4/6.5/3.5. INFO only; much easier as expected.
- Class and relic tables are printed per difficulty with win rate, average Δ margin and median Δ margin. No class/relic pass/fail verdicts are applied.
- Class INFO goal (±10pp on Normal/Hard/Hell): Normal passes for all classes. Misses on Hard/Hell: Knight 96.5/57.1 vs 61.1/33.8; Rogue 98.2 Hard vs 61.1; Cleric 98.4/98.9 vs 61.1/33.8.
- Combat/economy relic INFO goal (+4..+15pp avg Δ margin on Hard): Iron +6.5, Scholar +9.1, Alchemist +8.2 and Berserker +10.8 pass. Misses: Vampire +15.4, Lucky +3.1, Glass +21.7, Miser 0.0, Bandolier 0.0. Info relics: Seer +1.0, Treasure Map −5.5; Cursed Idol −6.5 and 60.6 gems/run on Hard.
- Lucky Coin is applied in both game and sim (`+2 gold/pile`). Its Hard win/margin is unchanged because Hard's one-offer-per-shop stock limits spending: average unspent gold at the end is 6.32 without Lucky and 56.69 with it (+50.38).
- Gem estimate: 245 💎 total, 149 💎 after one-time achievements; 29 typical (blind Normal) runs to unlock everything (25–40 met). No further tuning was applied.

---

## 5. Screens & UX

1. **Title screen:** game name, gem balance, a difficulty picker (Easy/Normal unlocked; Hard/Hell show a lock and "Win on Normal/Hard to unlock"), a class picker, New Run, Continue (only when a valid saved run exists), **⛺ Camp**, the selected mode's best result and runs/wins, and How to Play. Continue resumes mid-floor, mid-shop, mid-relic-choice, or a finished run's end screen at its saved difficulty. `?unlockAll=1` unlocks every mode in dev builds; `?gems=500` adds test gems.
2. **Game screen** (portrait-first layout):
   - **Top HUD:** ❤️ HP/Max (with a bar), 🛡️ shield, ⭐ level + XP bar, 💰 gold, floor number, and a difficulty chip.
   - **Monster legend:** a compact row under the HUD listing every monster type on the floor — emoji, remaining count, power and marked count (`🐀×4 ·1 (2 marked) 🦇×2 ·2`). Hidden until the floor is generated; a fully defeated type stays listed, faded with a struck-through `×0`. A type is highlighted when more tiles are marked than monsters remain. On narrow screens the marked suffix compacts to `(2)` so the legend stays one line; the accessible label keeps the full "2 marked" wording.
   - **Mark picker:** long-press, right-click or a Flag-mode tap opens a small popover on the tile with 🚩 unknown, the floor's monsters (emoji + power) and ✕ clear. 44 px buttons, current mark highlighted, fully on screen, closes on outside tap or Escape.
   - **First-play hint:** a dismissible banner ("Numbers show the total power of nearby monsters. Rats = 1, Bats = 2…") with an × button. It replaces the message line while visible so the board keeps its size on a 360×640 screen, and is dismissed by × or by the first reveal; dismissal is remembered in settings.
   - **Board:** centred, as large as the viewport allows, square tiles. Marked tiles keep the hidden background and show the mark (see §2.10).
   - **Bottom bar:** 🚩 Flag mode toggle, 📜 Scroll (count), ⚙️ Settings. The settings menu holds the remaining-power assist, New run and Quit to title, keeping the bar to three 44 px buttons.
   - **Message line:** short feedback ("A Bat bit you for 2!", "+3 gold", "Level up!").
3. **Floor summary + Shop screen.** One screen shows the floor's monsters slain, gold earned, tiles revealed, HP/shield and the clear bonus. When the mode schedules a shop, it also shows the four offers (with difficulty-scaled prices) and gold/spend total; otherwise it shows a short "No shop here" note and a Continue button. Each offer is one purchase per visit. After floors 3 and 6 a click-guarded relic-choice overlay offers 1 of 3 unlocked relics or Skip; the shop cannot be left until it is resolved.
4. **Game Over screen** and **Victory screen** with run stats (class, floor, level, gold left/earned/spent, monsters slain, tiles revealed, seed), the gem breakdown, achievements earned, a “New unlock affordable!” hint, and "Play again" / "Title".

### Visual feedback (keep it simple, CSS-driven)

- Flip animation when revealing (CSS 3D rotate or scale, about 240 ms; cascades staggered by 18 ms per tile up to 220 ms).
- Screen/tile shake and red flash when damaged; green flash on heal; gold sparkle on level up.
- Number colours like classic Minesweeper (1 blue, 2 green, 3 red, 4 navy, 5 maroon, 6+ teal/black). Ensure good contrast.
- **Tile layout:** deduction numbers are full-size and colour-coded in the centre. Uncollected items, live monsters and stairs keep the icon centred with a larger, high-contrast corner badge (about 40% of the main number size, minimum 12px); defeated monsters show a full-size faded emoji (greyscale, ~28% opacity) behind the centred number, and collected items render like empty tiles with no icon or tint.
- **Marks:** a monster mark is a hidden tile with the monster emoji faded behind its power in the mark colour and a small 🚩 in the corner; unknown marks use the classic flag look.
- **Assist numbers:** with the remaining-power assist on, 0 is dimmed and negative values are red; otherwise numbers use the classic colour ramp.
- Respect `prefers-reduced-motion` (disable shakes/flips).

### Art

- MVP uses **emoji plus CSS-styled tiles**. All visuals for content types come from one mapping in `src/ui/sprites.ts` so they can be swapped for pixel art later.

### Sound (implemented in Milestone 5)

- Tiny Web Audio "blip" sounds generated in code (no audio files): flip, hit, pickup, level up, death, victory, Dragon, scroll and buy. Start the audio context only after the first user interaction (required by iOS). Mute toggle saved in settings.

---

## 6. Tech Stack

- **Language:** TypeScript (strict mode).
- **Build/dev:** Vite (vanilla TS template).
- **Rendering:** **DOM + CSS Grid** (each tile is a `<button>`). A tap grid with text and numbers is simpler, more accessible and more responsive in the DOM than on a canvas. No canvas needed.
- **Tests:** Vitest for all game logic.
- **Lint/format:** ESLint + Prettier (optional but recommended).
- **PWA:** `vite-plugin-pwa` (Milestone 6) for install-to-home-screen and offline play.
- **No UI framework** (no React/Vue). Plain TS modules keep it small.
- **Hosting:** static build (`dist/`) on **Cloudflare Pages**, connected to a **private GitHub repository**. Cloudflare Access (Zero Trust free plan) gates production and preview deployments with one-time PIN login and an approved-email allow list. The Vite `base` is `./`, so the same build also works from a subpath if needed.

---

## 7. Architecture

### 7.1 Principles

- **Game logic is pure:** functions take a state plus an action and return a new state plus a list of **events** (e.g. `{type:'damaged', amount:2}`). No DOM, no `Math.random` (use the seeded RNG), no timers.
- **The UI layer** renders from state and plays animations/sounds from events.
- **Input is device-agnostic:** touch, mouse and keyboard all map to the same actions (`reveal(i)`, `setMark(i, mark)`, `useScroll(i)`, `collect(i)`, `descend()`, `buy(offerId)`, `leaveShop()`).
- **One tap, one resolver:** a tile tap calls `reveal(i)`, which reveals a hidden tile (fighting a monster immediately), fights a revealed live monster, or collects a revealed item. The smaller actions remain available for tests and future UI.

### 7.2 Folder structure

```
flip-dungeon/
├─ index.html
├─ package.json
├─ vite.config.ts
├─ tsconfig.json
├─ public/            # icons, manifest assets
├─ src/
│  ├─ main.ts         # bootstraps app, screen routing
│  ├─ config.ts       # ALL balance numbers & floor table
│  ├─ game/
│  │  ├─ types.ts     # data types (see 7.3)
│  │  ├─ rng.ts       # seeded PRNG
│  │  ├─ generate.ts  # floor generation
│  │  ├─ board.ts     # neighbours, adjacency, cascade
│  │  ├─ actions.ts   # reveal, mark, collect, scroll, descend, buy
│  │  └─ progression.ts # xp/levels, shop offers, win/lose
│  ├─ ui/
│  │  ├─ render.ts    # board + HUD rendering
│  │  ├─ input.ts     # tap / long-press / right-click / keyboard
│  │  ├─ clickGuard.ts # 400ms mobile ghost-click guard for overlays
│  │  ├─ screens.ts   # title, shop, game over, victory
│  │  ├─ settings.ts  # ⚙️ settings menu (assist, new run, quit)
│  │  ├─ effects.ts   # animations from events
│  │  ├─ audio.ts     # optional web-audio blips
│  │  └─ sprites.ts   # content → emoji/visual mapping
│  ├─ storage.ts      # save/load run, settings, best results
│  └─ styles.css
└─ tests/
   ├─ rng.test.ts
   ├─ generate.test.ts
   ├─ board.test.ts
   └─ actions.test.ts
```

### 7.3 Core types (guide; adjust as needed)

```ts
type MonsterId =
  "rat" | "bat" | "skeleton" | "goblin" | "ghost" | "ogre" | "dragon";
type TileMark = "unknown" | MonsterId;
type ItemId = "gold" | "potion" | "shield" | "scroll" | "heart" | "chest";
type ShopOfferId = "potion" | "scroll" | "shield" | "maxHp";

type TileContent =
  | { kind: "empty" }
  | { kind: "monster"; monster: MonsterId; power: number; alive: boolean }
  | { kind: "item"; item: ItemId; amount?: number; collected: boolean }
  | { kind: "stairs" };

interface Tile {
  content: TileContent;
  revealed: boolean;
  mark: TileMark | null;
  adjacentPower: number;
}

interface Player {
  hp: number;
  maxHp: number;
  shield: number;
  level: number;
  xp: number;
  gold: number;
  scrolls: number;
}

type Status = "awaitingFirstTap" | "playing" | "shop" | "dead" | "won";

interface RunStats {
  monstersSlain: number;
  goldEarned: number;
  goldSpent: number;
  tilesRevealed: number;
}

interface GameState {
  version: number; // save format version
  difficulty: Difficulty; // easy | normal | hard | hell
  runSeed: number;
  floor: number;
  width: number;
  height: number;
  tiles: Tile[]; // index = y * width + x
  player: Player;
  status: Status;
  stats: RunStats;
  floorStartStats: RunStats; // baseline for the floor summary
  shopBought: ShopOfferId[]; // current between-floor shop stock
  resultRecorded: boolean; // finished run already folded into best results
  causeOfDeath?: MonsterId;
}

type GameEvent =
  | { type: "revealed"; indices: number[] }
  | {
      type: "fought";
      index: number;
      monster: MonsterId;
      damage: number;
      absorbed: number;
      xp: number;
    }
  | { type: "collected"; index: number; item: ItemId; amount?: number }
  | { type: "levelUp"; level: number }
  | { type: "scrollUsed"; index: number }
  | { type: "bought"; offer: ShopOfferId; price: number }
  | { type: "shopOpened"; floor: number }
  | { type: "descended"; floor: number }
  | { type: "chestAppeared"; index: number }
  | { type: "died" }
  | { type: "floorCleared" }
  | { type: "won" };
```

### 7.4 Persistence (`localStorage`)

- `flipdungeon.run`: the current `GameState` in a versioned envelope (`SAVE_VERSION` 6), saved after **every state-changing action** (first tap, reveal, mark, scroll, descend, relic choice, shop purchase, leave shop, new run, death/victory). This includes `difficulty`, `classId`, `relics`, `relicPool`, `relicChoice`, marks, `shopBought`, `floorStartStats`, `bossFightLow`, the stored `runSummary`, `resultRecorded` and all stats. On load it is structurally validated; corrupt or pre-v5 saves are removed gracefully, while v5 saves are migrated with Adventurer/no relics/zeroed new counters. A finished run's save is kept while its end screen is open (refresh still resumes it) and is cleared when the end screen is dismissed to the title or a new run starts.
- `flipdungeon.best`: a versioned per-difficulty best book (highest floor, then level, then gold left) plus runs/wins per mode. Recorded once per finished run via `resultRecorded`, so reloading an end screen never double-counts. Abandoned runs are not counted. Version 1 (single M4 best) migrates into Normal.
- `flipdungeon.unlocks`: the unlocked difficulty list (always at least Easy/Normal). Winning Normal unlocks Hard, winning Hard unlocks Hell; `?unlockAll=1` unlocks all in dev.
- `flipdungeon.settings`: sound on/off, reduced motion override, remaining-power assist and first-play hint dismissal.
- `flipdungeon.meta`: versioned persistent meta (gems, unlocked relics/classes, achievements, selected class, run/win counts and lifetime gems). Missing/corrupt data starts fresh; if the key is new, achievements provable from `flipdungeon.best` are awarded retroactively. Unlock purchases and achievement rewards are written immediately.
- Wrap all storage access in try/catch (private browsing can throw). Include `version`, and discard incompatible saves gracefully.
- On refresh the app opens the title; Continue restores the exact saved state (board, marks, shop, or end screen) at its saved difficulty.
- Note: saves are per device/browser. Cross-device sync is out of scope.

---

## 8. Mobile & Desktop Requirements (must-haves)

- `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`
- Tiles at least **44×44 px** on mobile. Compute the tile size from the available width/height so the whole board fits with **no scrolling** on a 360×640 portrait screen and up.
- Use `100dvh` (with a fallback) for full-height layout, to handle the iOS address bar.
- Respect safe areas: `padding: env(safe-area-inset-*)`.
- Prevent unwanted gestures on the game screen: `touch-action: manipulation` (no double-tap zoom), `overscroll-behavior: none` (no pull-to-refresh), `user-select: none` and `-webkit-touch-callout: none` on tiles (no long-press callout/selection).
- Use **Pointer Events** (`pointerdown`/`pointerup`) for unified mouse/touch input. A long-press must cancel if the pointer moves more than ~10 px, and must not also trigger a reveal.
- **Ghost-click guard:** mobile browsers emit a compatibility `click` after a tap's `pointerup`. Any overlay opened by that tap (descend/New Run confirms, shop/summary, Game Over, Victory, settings, mark picker) swallows `click`/`pointerdown` for **400 ms** after opening, so the follow-up click cannot dismiss it or press its buttons. Keyboard-generated clicks (`detail === 0`) are allowed immediately. All screen overlays share the guard in `ui/clickGuard.ts`; How to Play is inline text, not an overlay.
- Desktop: right-click opens the mark picker; `contextmenu` is prevented app-wide while a run is mounted (picker and HUD included), and only the left-button click applies an option. Optional keyboard support: arrow keys move a focus cursor, Space/Enter reveals, number keys mark the hovered/focused tile with the matching power, F marks unknown, 0/Backspace clears, S uses a scroll.
- Desktop layout: centre the game in a max-width column (~520 px). It may grow tiles larger on big screens, up to a sensible cap.
- Works in landscape on phones (the board may shrink, and the HUD can move to the side), but portrait is the primary layout.
- Accessibility: tiles are buttons with `aria-label`s ("Hidden tile, row 2 column 3", "Defeated bat, 10 nearby power"). Colour is never the only signal.

---

## 9. Milestones

### Milestone 0: Project setup

- Vite + TypeScript (strict) project, Vitest configured, ESLint/Prettier.
- Scripts: `dev`, `build`, `preview`, `test`.
- Basic `index.html` with viewport meta and an empty app shell.
- **Done when:** `npm run dev` shows a placeholder page; `npm run test` runs a sample test; `npm run build` succeeds.

### Milestone 1: The board (pure Minesweeper core)

- Seeded RNG, floor generation (§4.3) using floor 1 from the config, adjacency computation, reveal, cascade, marking.
- Render the grid with CSS Grid; tap/click to reveal, right-click / long-press / flag mode to mark.
- Revealing a monster for now just shows it (no combat yet).
- **Tests:** same seed gives the same board; first tap always yields a 0-tile cascade; adjacency sums are correct; cascade stops at numbered tiles and never reveals monsters or marked tiles; exact content counts match the config.
- **Done when:** you can play a "board-clearing" Minesweeper-like game on phone and desktop, and the board fits the screen at 360×640 without scrolling.

### Milestone 2: Combat, items, progression

- Player stats, the HUD, combat on reveal, defeated tiles, XP and levelling, item collection by tapping, scrolls with targeting mode, stairs + descend confirmation, clear bonus, floors 1–10 from the config, death → Game Over screen.
- **Tests:** damage formula with shield; XP thresholds and level-up healing; potion caps at max HP; shield cap converts to gold; scroll reveals 3×3 without combat; tapping a live revealed monster starts combat; death sets status `dead`.
- **Done when:** a full run from floor 1 to death or floor 10 is playable.

### Milestone 3: Shop, win condition, screens

- Shop between floors (§2.8) with purchase validation; floor 10 Dragon + chest victory; title screen; floor summary; Victory screen; run stats.
- **Tests:** can't buy without enough gold; shield purchase respects cap; the chest appears only after the Dragon is defeated; opening the chest sets `won`.
- **Implemented:** title screen (session best, no Continue until M4), a combined floor-summary + shop screen, one purchase per offer per visit, the ⚙️ settings menu (assist/new run/quit), the Dragon chest victory and run stats on both end screens.
- **Done when:** a complete run can be won or lost and you can start a new one from the title screen.

### Milestone 4: Persistence

- Auto-save after every state-changing action, "Continue" on the title screen, best results, settings. Versioned saves with graceful fallback.
- **Implemented:** versioned run saves (difficulty, class, relics, board, marks, shop stock, status, stats, boss HP and Max HP purchase count), Continue restoring mid-floor/shop/end screens, per-difficulty best results with runs/wins and once-per-run recording, unlock persistence, corrupt/old-save cleanup and v5→v6 run migration. `SAVE_VERSION` is 6. Meta lives separately in `flipdungeon.meta`.
- **Tests:** run round-trips (marks, shop state and difficulty), corrupt JSON/old version/structurally invalid saves are discarded, storage failures are non-fatal, per-difficulty bests and unlocks merge correctly and ignore corrupt data, settings persist.
- **Done when:** refreshing the page mid-floor (including mid-shop) resumes exactly where you were; a corrupted/old save doesn't crash the game.

### Post-M4: Difficulty modes

- Four data-driven presets in `config.ts` (Easy/Normal/Hard/Hell) modify the base table (§4.4): shops, gold/price multipliers, potions, scroll cap/board scrolls, extra monsters, level-up heal, starting HP and Dragon power.
- Title picker with locked modes, unlock chain (Normal win → Hard, Hard win → Hell), per-mode bests, `?unlockAll=1` dev switch.
- No-shop floors still show the floor summary with Continue; scroll offers and board pickups respect the carry cap.
- Final-floor economy: once no shop remains, boards skip gold, the clear bonus is skipped, and capped scrolls stay on the board.
- **Tests:** modifier application, scroll cap conversion/disabled offer, shop scheduling, unlock chain/persistence, per-difficulty bests, save difficulty, final-floor gold/scroll rules.
- **Sim:** every bot on every mode; final table in §4.4. All targets met (INFO).

### Post-M4: Boss fights

- Normal/Hard Dragon multi-turn boss HP, persistent damage, boss HP bar and Hard awake cost.
- Hell Hydra body + four enraging heads, body guard, body boss HP and chest.
- Max HP shop price rises by +4 per purchase in a run.
- **Implemented:** boss HP stored on the monster tile, `bossExchange` action, awake damage, Hydra enrage events, boss bar, Hydra/awake feedback, and boss-aware sim metrics.
- **Tests:** reveal-then-exchange, persistent boss damage, kill chest, Easy one-hit, Hard awake damage, Hydra guard/enrage/body fight, Max HP price steps, boss HP save round-trip, head marks/assist.
- **Sim:** initial and final boss tables in §4.5; all targets met. All targets are INFO.

### Post-M4: Meta-progression (Phase 1)

- **Gems:** persistent currency from every finished run, with the formula in §4.6.1, Cursed Idol doubling, end-screen breakdown and affordability hint.
- **Relics:** 1-of-3 offers after floors 3 and 6 from the permanent unlocked pool, skip, per-run ownership, HUD icons/tooltips, and a boss-HP trade-off on every combat relic.
- **Classes:** title-screen picker and persisted selection; tuned Adventurer/Knight/Rogue/Cleric values.
- **Camp:** separate `flipdungeon.meta` save, Relics/Classes/Achievements tabs, confirmation-guarded purchases, achievement list and retroactive awards from existing best results.
- **Saves:** `SAVE_VERSION` 6 with v5 run migration; existing best results/unlocks preserved.
- **Sim:** baseline difficulty targets, boss-margin reporting for every class and relic, and gem economy; reporting in §4.6.5.
- **Phase 2 (later):** curses/challenge levels after beating Hell, bestiary, cosmetics from achievements and a daily seed. Revisit class/relic outcomes after smoothing the Hard boss curve.

### Milestone 5: Juice & polish

- **Implemented:** CSS flip animation with staggered reveal order (18 ms per tile, capped at 220 ms); red damage flash + screen shake; green heal flash; gold level-up flash and HUD pop; floating `+3 💰` / `−2 ❤️` text; distinct Dragon-defeat and chest-opening banners; generated Web Audio blips for flip, hit, pickup, level-up, death, victory, Dragon, scroll and buy, unlocked on the first pointer/key gesture; Settings sound toggle; tri-state motion setting (`system` / `reduced` / `full`) that defaults to the OS preference and exposes a `data-motion` CSS hook; 5-step How to Play overlay from the title and Settings, guarded against ghost clicks; board top-aligned below the HUD with width/height-aware tile sizing (min 24 px, max 72 px) so tall phones grow tiles and keep spare space near the bottom controls.
- **Tests:** settings persistence for sound/motion; `resolveMotion` precedence; manual 360×640, 360×800 and 1920×1080 touch/desktop checks covering title, How to Play, settings, board fit, flip/damage/heal/level-up/Dragon/chest effects, audio unlock/mute and reduced motion.
- **Done when:** the game feels responsive and satisfying; reduced motion disables shake/flip; audio is optional and starts only after interaction.

### Milestone 6: PWA & deployment

- `vite-plugin-pwa` with `registerType: 'prompt'`, `injectRegister: false` and a manual `registerSW` call. Manifest: name **Flip Dungeon**, theme/background `#10131c`, `display: standalone`, `orientation: portrait`, 192/512/maskable-512 icons. Workbox precaches the app shell and skips `/cdn-cgi/*` so Cloudflare Access endpoints are never answered with the cached shell. `useCredentials: true` emits the manifest link with `crossorigin="use-credentials"`, so the manifest and its icons send the Access session cookie instead of being blocked.
- In-app **“Update available — tap to reload”** prompt (`src/ui/pwa.ts`). A new worker waits; the player chooses when to reload. No silent mid-run swap. The run auto-save covers the reload.
- Production-build hygiene: dev-only `?seed`, `?floor`, `?unlockAll` and the simulator are guarded by `import.meta.env.DEV`; `npm run verify:prod` builds and fails if those strings appear in `dist/`.
- Privacy: code lives in a **private GitHub repo**; Cloudflare Pages auto-deploys `main`; Cloudflare Access (Zero Trust free plan) protects production and preview hostnames with one-time PIN login and an approved-email policy. No secrets or tokens are committed. `public/robots.txt` and `public/_headers` add noindex/security headers as belt-and-braces.
- Deployment and player-management instructions live in `README.md`, including the service-worker/Access interaction and how to add/remove allowed emails.
- **Done when:** the game can be added to an iPhone/Android home screen, launches full-screen, works offline after the first authorized load, and is reachable only through the Access login.

---

## 10. Testing Checklist (manual, every milestone from 1 onward)

- [ ] iPhone Safari (portrait + landscape): taps, long-press mark picker, no zoom, no pull-to-refresh, no text-selection callout, safe areas respected.
- [ ] Android Chrome: same as above, plus haptic on marking.
- [ ] Desktop Chrome/Firefox/Safari/Edge: left-click reveal, right-click mark picker (no context menu), number/F/0 shortcuts, window resizing re-fits the board.
- [ ] Small screen (360×640) and large screen (1920×1080): board fits without scrolling and tiles are ≥44 px on mobile.
- [ ] Refresh mid-run resumes correctly mid-floor, in the shop, and on Victory/Game Over via Continue.
- [ ] Continue is hidden for corrupt or old-version saves and the game still starts normally.
- [ ] Shop: each offer can be bought once, disabled offers explain why, gold/spend update immediately, and the summary + shop fit a 360×640 screen without scrolling.
- [ ] Victory: the Dragon leaves a chest, opening it shows the Victory screen with run stats; title/settings/new-run/quit flows work.
- [ ] Difficulty picker: Easy/Normal start unlocked; Hard/Hell show 🔒 and the correct “Win on … to unlock” hint; the chain persists, per-mode bests are correct, and `?unlockAll=1` unlocks all in dev.
- [ ] Difficulty in play: starting HP/level-up heal/Dragon power/potions/scroll cap/shop schedule match §4.4; a no-shop floor shows summary + Continue; a scroll at the cap converts to +2 gold and the shop scroll offer is disabled.
- [ ] Boss fights: Normal/Hard show the Dragon boss bar; each tap is one exchange, damage persists across item collection, the killing blow still counterattacks, and death ends the run. Easy remains one-hit.
- [ ] Hard boss: after the Dragon is revealed, every other reveal costs 1 HP (shield first), and “The Dragon is awake 🔥” is visible until it dies.
- [ ] Hell Hydra: body + four heads are hidden monsters, heads count in numbers/legend, the body says “Its heads protect it” until all heads die, each head enrages the rest, and the body fight leaves the chest. Marks/picker/assist use the current head power.
- [ ] Max HP shop price rises by +4 for each purchase in the run.
- [ ] Gems: finish runs on each difficulty and check the breakdown, difficulty multiplier, Cursed Idol doubling, achievement rewards and “New unlock affordable!” hint; reopening the end screen does not award twice.
- [ ] Camp: gems persist, locked relics/classes show costs, purchases confirm and deduct, Achievements show locked/earned, and existing Hard/best data migrates without losing unlocks.
- [ ] Class picker: the selected class persists; Knight/Rogue/Cleric start and shop modifiers apply; the board still fits 360×640 with up to two relic icons.
- [ ] Relic choice: floors 3 and 6 offer 1 of 3 unlocked/unowned relics or Skip; the shop cannot be left until resolved; owned relics show in the HUD with tap/hover details.
- [ ] Mobile ghost clicks: tapping revealed stairs opens the descend confirmation and it stays open; the same holds for mark picker, settings, New Run, shop/summary, relic choice, Camp, Game Over and Victory.
- [ ] How to Play opens from the title and Settings, shows 5 steps (including gems/Camp), and survives a ghost tap on its backdrop.
- [ ] Sound starts only after the first tap; the Settings mute toggle stops blips and the choice persists.
- [ ] Reduced motion follows the OS by default; the Settings System/Reduced/Full override changes flip/shake immediately.
- [ ] Tall phone (360×800): the board stays top-aligned, tiles grow to the width limit, and the spare space sits above the bottom controls.
- [ ] PWA: install from the production build on iOS/Android; it launches standalone in portrait and opens offline after the first authorized load.
- [ ] PWA behind Access: the manifest link has `crossorigin="use-credentials"`; the manifest, 192/512 icons and service worker all load for a signed-in user, and installation is offered.
- [ ] PWA update: a new deployment shows “Update available — tap to reload”; the app does not reload silently mid-run; tapping reload resumes the saved run.
- [ ] Access: an approved email receives a one-time PIN and can play; an unapproved email is denied. Production and preview hostnames are both protected.
- [ ] Production hygiene: `npm run verify:prod` passes and `dist/` contains no `?seed`, `?floor`, `?unlockAll`, `readDevOptions` or `createDevRun` strings.
- [ ] Use Chrome DevTools device emulation during development, but always confirm on a **real phone** too (run `npm run dev -- --host` and open the LAN URL on the phone).

---

## 11. Phase 2 (later) and other ideas

- **Curses / challenge levels** after beating Hell: optional run modifiers with their own gem multipliers and best-result tracking.
- **Bestiary:** discovered monsters, powers and flavour text, with completion rewards.
- **Cosmetics from achievements:** tile themes, relic frames and title badges.
- **Daily seed:** one shared seeded run per day with a shareable result.
- **More class depth:** revisit Knight/Rogue/Cleric after smoothing the Hard boss threshold so their signature effects can be stronger while staying inside the ±10pp guardrail.
- Special tiles: traps, locked doors + keys, mimics disguised as chests, shrines.
- Monsters with abilities (e.g. ghosts that don't count toward numbers, an Ogre that hits twice).
- Endless mode past floor 10 with a leaderboard.
- Pixel-art sprite sheet to replace emoji.
- Cloud save / cross-device sync.

---

## 12. Definition of Done for v1

A player on a phone or PC can open the URL (or the home-screen app), read How to Play, choose a class, start a run, flip tiles with deduction from the numbers, fight monsters, collect items, level up, pick relics, shop between floors, descend 10 floors, beat the Dragon or die trying, earn gems, spend them in Camp, see their stats, and start again — with meta and run progress surviving a page refresh, and no scrolling, zooming or gesture glitches on mobile.
