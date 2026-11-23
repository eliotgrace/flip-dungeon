# Roguelike Game Ideas (saved for later)

All ideas are web-based, turn-based or tap-friendly, and designed to play on both mobile and desktop.
Suggested stack for any of them: TypeScript + Vite, DOM/CSS or HTML5 Canvas, installable as a PWA.

---

## Simple ideas (second batch, favourites)

### 1. Flip Dungeon ✅ *in development*
Minesweeper meets a dungeon crawl. Flip face-down tiles to find gold, potions, monsters and the stairs. Numbers show the monster strength hidden nearby. See `flip-dungeon-plan.md`.

### 2. Slime Time
You're a small slime in a single-screen dungeon. Bump into anything smaller than you to eat it and grow; bump into anything bigger and you lose a chunk of yourself. Size is both health and strength. Eat enough to unlock the exit, then descend to a floor where everything is bigger.
- **Controls:** swipe / arrow keys, one tile per move.
- **Roguelike bits:** random layouts, permadeath, odd foods with temporary powers (a pepper lets you breathe fire, a jelly makes you split in two).
- **Hook:** understood in five seconds; "can I eat that yet?"

### 3. Dice Road
Your hero walks a straight road, one encounter at a time: monster, chest, campfire, shop. In fights, roll a handful of dice and assign each one to attack, block or a special ability, then the monster takes its turn. Beating bosses earns new and better dice (a die with two sixes, a fire die, a healing die).
- **Controls:** tap to roll, then tap or drag dice into slots.
- **Roguelike bits:** random encounters, permadeath, building a dice bag over the run.
- **Hook:** no map at all, so it's very easy to build; easy to expand with more dice, heroes and events.

---

## Earlier ideas (first batch)

### 4. Lanternfall
A classic grid dungeon crawler where your lantern burns fuel every turn. Light is both your health clock and your vision. Enemies are only visible inside the light radius, and some of them are drawn to it. Dim the lantern to sneak past threats, at the cost of seeing less.
- Relics with synergies (e.g. "enemies killed in darkness drop oil"); unlockable lantern types between runs.
- Scope: medium (dungeon generation, field of view, enemy AI).

### 5. Hexbound
A tactical puzzle roguelike on small hex boards (about 7×7) that fit a phone screen. Enemies show their next move in advance (Into the Breach style). Use leap, push and swap abilities to make enemies hit each other or fall into pits. Pick one upgrade from three between floors.
- Short runs of 10–15 minutes, plus a daily seeded challenge.
- Scope: small to medium.

### 6. Deckdelve
A card-driven dungeon roguelike: your deck is your character. Movement, attack and utility cards are played on a small combat grid; dungeon rooms are laid out on a Slay-the-Spire-style node map. Add cards from treasure, and remove or upgrade them at shrines.
- Starting "classes" defined by their starter decks.
- Scope: medium to large (lots of balancing).

---

## Possible mash-ups to remember
- Hexbound + Lanternfall's light mechanic.
- Flip Dungeon + Dice Road (roll dice when you flip a monster).
- Slime Time + Flip Dungeon (a slime that grows from what it uncovers).
