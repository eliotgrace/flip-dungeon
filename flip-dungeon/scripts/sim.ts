import { FINAL_FLOOR, SCROLL_RADIUS } from '../src/config';
import { createRun, descend, reveal, useScroll } from '../src/game/actions';
import { getArea, getNeighbours } from '../src/game/board';
import { resolveDamage } from '../src/game/progression';
import { mulberry32 } from '../src/game/rng';
import type { GameState, ItemId } from '../src/game/types';

/**
 * Balance simulator for `npm run sim`.
 *
 * Runs 1,000 seeded games with two bots using only the pure game logic:
 * - blind: random reveals, grabs what it can, descends as soon as the stairs appear;
 * - oracle: perfect knowledge, safe-path exploration, fights only with >= 3 HP spare.
 *
 * Until the M3 chest exists, reaching floor 10 counts as a win.
 */

const RUNS = 1000;
const BASE_SEED = 1_000_003;
const MAX_ACTIONS = 5000;
const EARLY_DEATH_FLOOR = 4;

type Bot = (seed: number) => GameState;

const ITEM_PRIORITY: Record<ItemId, number> = {
  potion: 0,
  shield: 1,
  heart: 2,
  scroll: 3,
  gold: 4,
  chest: 5,
};

function hiddenIndices(state: GameState): number[] {
  const hidden: number[] = [];
  for (let index = 0; index < state.tiles.length; index += 1) {
    const tile = state.tiles[index]!;
    if (!tile.revealed && !tile.flagged) hidden.push(index);
  }
  return hidden;
}

function findRevealedStairs(state: GameState): number {
  return state.tiles.findIndex((tile) => tile.revealed && tile.content.kind === 'stairs');
}

/** Best revealed item to pick up next; full-HP potions cannot be consumed. */
function findCollectableItem(state: GameState): number {
  let best = -1;
  let bestPriority = Number.POSITIVE_INFINITY;

  for (let index = 0; index < state.tiles.length; index += 1) {
    const tile = state.tiles[index]!;
    if (!tile.revealed || tile.content.kind !== 'item' || tile.content.collected) continue;
    if (tile.content.item === 'potion' && state.player.hp >= state.player.maxHp) continue;

    const priority = ITEM_PRIORITY[tile.content.item];
    if (priority < bestPriority) {
      bestPriority = priority;
      best = index;
    }
  }

  return best;
}

/** Hidden, unflagged tiles touching the revealed area. */
function frontierIndices(state: GameState): number[] {
  const seen = new Set<number>();

  for (let index = 0; index < state.tiles.length; index += 1) {
    if (!state.tiles[index]!.revealed) continue;
    for (const neighbour of getNeighbours(index, state.width, state.height)) {
      const tile = state.tiles[neighbour]!;
      if (tile.revealed || tile.flagged) continue;
      seen.add(neighbour);
    }
  }

  return [...seen];
}

/**
 * First step of a shortest path from the revealed frontier to `target`, walking
 * only through hidden non-monster tiles. Returns -1 when no safe path exists.
 */
function safePathFirstStep(state: GameState, target: number, starts: number[]): number {
  if (starts.includes(target)) return target;

  const queue = [...starts];
  const seen = new Set(starts);
  const parent = new Map<number, number>();
  for (const start of starts) parent.set(start, -1);

  while (queue.length > 0) {
    const node = queue.shift()!;
    for (const neighbour of getNeighbours(node, state.width, state.height)) {
      if (seen.has(neighbour)) continue;
      const tile = state.tiles[neighbour]!;
      if (tile.revealed || tile.flagged) continue;
      if (tile.content.kind === 'monster') continue;

      seen.add(neighbour);
      parent.set(neighbour, node);
      if (neighbour === target) {
        let step = neighbour;
        while (parent.get(step) !== -1) step = parent.get(step)!;
        return step;
      }
      queue.push(neighbour);
    }
  }

  return -1;
}

/** Safe tile to reveal next, preferring the safe route to the stairs and useful loot. */
function chooseSafeFrontier(state: GameState): number {
  const safeFrontier = frontierIndices(state).filter(
    (index) => state.tiles[index]!.content.kind !== 'monster',
  );
  if (safeFrontier.length === 0) return -1;

  const stairs = state.tiles.findIndex((tile) => tile.content.kind === 'stairs');
  if (stairs >= 0 && !state.tiles[stairs]!.revealed) {
    const step = safePathFirstStep(state, stairs, safeFrontier);
    if (step >= 0) return step;
  }

  let best = -1;
  let bestPriority = Number.POSITIVE_INFINITY;
  for (const index of safeFrontier) {
    const content = state.tiles[index]!.content;
    let priority = 10;
    if (content.kind === 'item') {
      priority =
        content.item === 'potion' && state.player.hp >= state.player.maxHp
          ? 20
          : ITEM_PRIORITY[content.item];
    }
    if (priority < bestPriority) {
      bestPriority = priority;
      best = index;
    }
  }
  return best;
}

/** Weakest frontier monster the oracle can fight while keeping at least 3 HP. */
function chooseSafeMonster(state: GameState): number {
  let best = -1;
  let bestPower = Number.POSITIVE_INFINITY;

  for (const index of frontierIndices(state)) {
    const content = state.tiles[index]!.content;
    if (content.kind !== 'monster') continue;

    const { damage } = resolveDamage(content.power, state.player.shield);
    if (state.player.hp - damage < 3) continue;

    if (content.power < bestPower) {
      bestPower = content.power;
      best = index;
    }
  }

  return best;
}

/** Scroll target that opens the most hidden safe ground (or the stairs). */
function chooseScrollTarget(state: GameState): number {
  let best = -1;
  let bestScore = 0;

  for (const index of frontierIndices(state)) {
    if (state.tiles[index]!.content.kind !== 'monster') continue;

    let score = 0;
    for (const areaIndex of getArea(index, state.width, state.height, SCROLL_RADIUS)) {
      const tile = state.tiles[areaIndex]!;
      if (tile.revealed || tile.flagged) continue;
      if (tile.content.kind !== 'monster') score += 1;
      if (tile.content.kind === 'stairs') score += 100;
    }

    if (score > bestScore) {
      bestScore = score;
      best = index;
    }
  }

  return best;
}

function playBlind(runSeed: number): GameState {
  const rng = mulberry32((runSeed ^ 0x27d4eb2f) >>> 0);
  let state = createRun(runSeed);
  let actions = 0;

  while (state.status !== 'dead' && state.floor < FINAL_FLOOR && actions < MAX_ACTIONS) {
    if (state.status === 'awaitingFirstTap') {
      state = reveal(state, Math.floor(rng() * state.tiles.length)).state;
      actions += 1;
      continue;
    }

    if (state.status !== 'playing') break;

    const item = findCollectableItem(state);
    if (item >= 0) {
      state = reveal(state, item).state;
      actions += 1;
      continue;
    }

    if (findRevealedStairs(state) >= 0) {
      const next = descend(state).state;
      if (next !== state) {
        state = next;
        actions += 1;
        continue;
      }
    }

    const hidden = hiddenIndices(state);
    if (hidden.length === 0) break;

    state = reveal(state, hidden[Math.floor(rng() * hidden.length)]!).state;
    actions += 1;
  }

  return state;
}

function playOracle(runSeed: number): GameState {
  const rng = mulberry32((runSeed ^ 0x85ebca6b) >>> 0);
  let state = createRun(runSeed);
  let actions = 0;

  while (state.status !== 'dead' && state.floor < FINAL_FLOOR && actions < MAX_ACTIONS) {
    if (state.status === 'awaitingFirstTap') {
      state = reveal(state, Math.floor(rng() * state.tiles.length)).state;
      actions += 1;
      continue;
    }

    if (state.status !== 'playing') break;

    const item = findCollectableItem(state);
    if (item >= 0) {
      state = reveal(state, item).state;
      actions += 1;
      continue;
    }

    const safe = chooseSafeFrontier(state);
    if (safe >= 0) {
      state = reveal(state, safe).state;
      actions += 1;
      continue;
    }

    const monster = chooseSafeMonster(state);
    if (monster >= 0) {
      state = reveal(state, monster).state;
      actions += 1;
      continue;
    }

    if (findRevealedStairs(state) < 0 && state.player.scrolls > 0) {
      const target = chooseScrollTarget(state);
      if (target >= 0) {
        state = useScroll(state, target).state;
        actions += 1;
        continue;
      }
    }

    if (findRevealedStairs(state) >= 0) {
      const next = descend(state).state;
      if (next !== state) {
        state = next;
        actions += 1;
        continue;
      }
    }

    break; // boxed in with no safe move left
  }

  return state;
}

interface Summary {
  floors: number[];
  wins: number;
  earlyDeaths: number;
}

function simulate(bot: Bot): Summary {
  const floors = Array.from({ length: FINAL_FLOOR + 1 }, () => 0);
  let wins = 0;
  let earlyDeaths = 0;

  for (let run = 0; run < RUNS; run += 1) {
    const seed = BASE_SEED + run;
    const state = bot(seed);
    floors[state.floor] = (floors[state.floor] ?? 0) + 1;

    if (state.floor >= FINAL_FLOOR && state.status !== 'dead') wins += 1;
    if (state.status === 'dead' && state.floor < EARLY_DEATH_FLOOR) earlyDeaths += 1;
  }

  return { floors, wins, earlyDeaths };
}

function printSummary(name: string, summary: Summary): void {
  console.log(`\n${name}`);
  console.log('  Floor reached:');
  for (let floor = 1; floor <= FINAL_FLOOR; floor += 1) {
    const count = summary.floors[floor] ?? 0;
    const share = ((count / RUNS) * 100).toFixed(1).padStart(5);
    console.log(`    ${String(floor).padStart(2)}: ${String(count).padStart(4)}  ${share}%`);
  }
  console.log(`  Win rate (floor ${FINAL_FLOOR}): ${((summary.wins / RUNS) * 100).toFixed(1)}%`);
  console.log(
    `  Died before floor ${EARLY_DEATH_FLOOR}: ${((summary.earlyDeaths / RUNS) * 100).toFixed(1)}%`,
  );
}

const started = Date.now();
console.log(`Flip Dungeon balance sim — ${RUNS} seeded runs per bot (seeds ${BASE_SEED}+n)`);

const blind = simulate(playBlind);
const oracle = simulate(playOracle);

printSummary('Blind bot', blind);
printSummary('Oracle bot', oracle);

const blindEarlyRate = blind.earlyDeaths / RUNS;
const oracleWinRate = oracle.wins / RUNS;
const blindPass = blindEarlyRate >= 0.8;
const oraclePass = oracleWinRate >= 0.7;

console.log('\nTargets:');
console.log(
  `  Blind dies before floor ${EARLY_DEATH_FLOOR} >= 80%: ${blindPass ? 'PASS' : 'FAIL'} (${(
    blindEarlyRate * 100
  ).toFixed(1)}%)`,
);
console.log(
  `  Oracle wins >= 70%: ${oraclePass ? 'PASS' : 'FAIL'} (${(oracleWinRate * 100).toFixed(1)}%)`,
);
console.log(`\nCompleted in ${((Date.now() - started) / 1000).toFixed(1)}s`);
