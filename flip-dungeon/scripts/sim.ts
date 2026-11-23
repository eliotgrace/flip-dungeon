import { FINAL_FLOOR, FLOORS, MONSTERS, SCROLL_RADIUS } from '../src/config';
import { buy, createRun, descend, leaveShop, reveal, useScroll } from '../src/game/actions';
import { getArea, getNeighbours } from '../src/game/board';
import { SHOP_OFFERS, resolveDamage, shopOfferBlockReason } from '../src/game/progression';
import { mulberry32, type Rng } from '../src/game/rng';
import type { GameState, ItemId, ShopOfferId } from '../src/game/types';

/**
 * Balance simulator for `npm run sim`.
 *
 * Runs 1,000 seeded games with two bots using only the pure game logic:
 * - blind: random reveals, grabs what it can, descends as soon as the stairs appear;
 * - oracle: perfect knowledge, safe-path exploration, fights only with >= 3 HP spare.
 *
 * From M3 both bots also visit the between-floor shop: the oracle follows a
 * fixed priority (heal, shield, max HP, scroll) while the blind buys at random.
 * The chest is now the real win condition.
 */

const RUNS = 1000;
const BASE_SEED = 1_000_003;
const MAX_ACTIONS = 5000;
const EARLY_DEATH_FLOOR = 6;
/** Ignore tiny late-floor samples when checking the death-rate trend. */
const MIN_DEATH_RATE_SAMPLE = 50;

interface FloorTrace {
  floor: number;
  peakHp: number;
  minHp: number;
  maxHpSeen: number;
  entryMaxHp: number;
  entryLevel: number;
  startSlain: number;
  startGoldEarned: number;
  startGoldSpent: number;
  fought: number;
  goldEarned: number;
  goldSpent: number;
  endHp: number;
  descended: boolean;
  died: boolean;
}

interface BotRun {
  trace: FloorTrace[];
  reachedFinal: boolean;
  won: boolean;
}

type Bot = (seed: number) => BotRun;
/** `null` disables purchases but still runs the between-floor flow. */
type ShopPolicy = ((state: GameState, rng: Rng) => GameState) | null;

const ITEM_PRIORITY: Record<ItemId, number> = {
  potion: 0,
  shield: 1,
  heart: 2,
  scroll: 3,
  gold: 4,
  chest: 5,
};

function newTrace(floor: number, state: GameState): FloorTrace {
  const player = state.player;
  return {
    floor,
    peakHp: player.hp,
    minHp: player.hp,
    maxHpSeen: player.maxHp,
    entryMaxHp: player.maxHp,
    entryLevel: player.level,
    startSlain: state.stats.monstersSlain,
    startGoldEarned: state.stats.goldEarned,
    startGoldSpent: state.stats.goldSpent,
    fought: 0,
    goldEarned: 0,
    goldSpent: 0,
    endHp: player.hp,
    descended: false,
    died: false,
  };
}

/** Track the floor's HP high-water mark, lowest point and fights. */
function observe(run: BotRun, state: GameState): void {
  const current = run.trace[run.trace.length - 1]!;
  current.peakHp = Math.max(current.peakHp, state.player.hp);
  current.minHp = Math.min(current.minHp, state.player.hp);
  current.maxHpSeen = Math.max(current.maxHpSeen, state.player.maxHp);
  current.fought = state.stats.monstersSlain - current.startSlain;
}

function finishFloorStats(run: BotRun, state: GameState): void {
  const current = run.trace[run.trace.length - 1]!;
  current.endHp = state.player.hp;
  current.goldEarned = state.stats.goldEarned - current.startGoldEarned;
  current.goldSpent = state.stats.goldSpent - current.startGoldSpent;
}

function closeTrace(run: BotRun, state: GameState): void {
  observe(run, state);
  finishFloorStats(run, state);
  if (state.status === 'dead') run.trace[run.trace.length - 1]!.died = true;
  run.won = state.status === 'won';
}

/** The floor is finished; the shop that follows still belongs to its economy. */
function enterShop(run: BotRun, state: GameState): void {
  const current = run.trace[run.trace.length - 1]!;
  current.endHp = state.player.hp;
  current.descended = true;
}

/** Close the shop-spending floor and start the trace for the new floor. */
function leaveShopRun(run: BotRun, next: GameState): void {
  finishFloorStats(run, next);
  if (next.floor >= FINAL_FLOOR) run.reachedFinal = true;
  run.trace.push(newTrace(next.floor, next));
}

function hiddenIndices(state: GameState): number[] {
  const hidden: number[] = [];
  for (let index = 0; index < state.tiles.length; index += 1) {
    const tile = state.tiles[index]!;
    if (!tile.revealed && tile.mark === null) hidden.push(index);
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

/** Hidden, unmarked tiles touching the revealed area. */
function frontierIndices(state: GameState): number[] {
  const seen = new Set<number>();

  for (let index = 0; index < state.tiles.length; index += 1) {
    if (!state.tiles[index]!.revealed) continue;
    for (const neighbour of getNeighbours(index, state.width, state.height)) {
      const tile = state.tiles[neighbour]!;
      if (tile.revealed || tile.mark !== null) continue;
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
      if (tile.revealed || tile.mark !== null) continue;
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

/** Weakest frontier monster the oracle can fight while keeping `minHpAfter` HP. */
function chooseSafeMonster(state: GameState, minHpAfter = 3): number {
  let best = -1;
  let bestPower = Number.POSITIVE_INFINITY;

  for (const index of frontierIndices(state)) {
    const content = state.tiles[index]!.content;
    if (content.kind !== 'monster') continue;

    const { damage } = resolveDamage(content.power, state.player.shield);
    if (state.player.hp - damage < minHpAfter) continue;

    if (content.power < bestPower) {
      bestPower = content.power;
      best = index;
    }
  }

  return best;
}

/** On the final floor, take a survivable Dragon fight as soon as it is reachable. */
function chooseDragon(state: GameState): number {
  for (const index of frontierIndices(state)) {
    const content = state.tiles[index]!.content;
    if (content.kind !== 'monster' || content.monster !== 'dragon') continue;

    const { damage } = resolveDamage(content.power, state.player.shield);
    if (state.player.hp - damage > 0) return index;
  }
  return -1;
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
      if (tile.revealed || tile.mark !== null) continue;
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

function buyIfPossible(state: GameState, offer: ShopOfferId): GameState {
  return buy(state, offer).state;
}

/** Oracle policy: heal first, then defence, then permanent HP, then scrolls. */
function oracleShop(state: GameState): GameState {
  let next = state;
  if (next.player.hp < next.player.maxHp / 2) next = buyIfPossible(next, 'potion');
  next = buyIfPossible(next, 'shield');
  next = buyIfPossible(next, 'maxHp');
  next = buyIfPossible(next, 'scroll');
  return leaveShop(next).state;
}

/** Blind policy: spend on a random affordable offer until nothing is left. */
function blindShop(state: GameState, rng: Rng): GameState {
  let next = state;

  while (next.status === 'shop') {
    const affordable = SHOP_OFFERS.filter(
      (offer) => shopOfferBlockReason(next.player, next.shopBought, offer) === null,
    );
    if (affordable.length === 0) break;

    const offer = affordable[Math.floor(rng() * affordable.length)]!;
    const bought = buy(next, offer.id).state;
    if (bought === next) break;
    next = bought;
  }

  return leaveShop(next).state;
}

function playBlind(runSeed: number, shop: ShopPolicy): BotRun {
  const rng = mulberry32((runSeed ^ 0x27d4eb2f) >>> 0);
  const shopRng = mulberry32((runSeed ^ 0x9e3779b9) >>> 0);
  let state = createRun(runSeed);
  const run: BotRun = {
    trace: [newTrace(1, state)],
    reachedFinal: false,
    won: false,
  };
  let actions = 0;

  while (state.status !== 'dead' && state.status !== 'won' && actions < MAX_ACTIONS) {
    observe(run, state);

    if (state.status === 'awaitingFirstTap') {
      state = reveal(state, Math.floor(rng() * state.tiles.length)).state;
      actions += 1;
      continue;
    }

    if (state.status === 'shop') {
      const next = shop ? shop(state, shopRng) : leaveShop(state).state;
      if (next === state) break;
      leaveShopRun(run, next);
      state = next;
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
        enterShop(run, next);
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

  closeTrace(run, state);
  return run;
}

function playOracle(runSeed: number, shop: ShopPolicy): BotRun {
  const rng = mulberry32((runSeed ^ 0x85ebca6b) >>> 0);
  const shopRng = mulberry32((runSeed ^ 0x9e3779b9) >>> 0);
  let state = createRun(runSeed);
  const run: BotRun = {
    trace: [newTrace(1, state)],
    reachedFinal: false,
    won: false,
  };
  let actions = 0;

  while (state.status !== 'dead' && state.status !== 'won' && actions < MAX_ACTIONS) {
    observe(run, state);

    if (state.status === 'awaitingFirstTap') {
      state = reveal(state, Math.floor(rng() * state.tiles.length)).state;
      actions += 1;
      continue;
    }

    if (state.status === 'shop') {
      const next = shop ? shop(state, shopRng) : leaveShop(state).state;
      if (next === state) break;
      leaveShopRun(run, next);
      state = next;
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

    if (state.floor === FINAL_FLOOR) {
      const dragon = chooseDragon(state);
      if (dragon >= 0) {
        state = reveal(state, dragon).state;
        actions += 1;
        continue;
      }
    }

    const safe = chooseSafeFrontier(state);
    if (safe >= 0) {
      state = reveal(state, safe).state;
      actions += 1;
      continue;
    }

    const monster = chooseSafeMonster(state, state.floor === FINAL_FLOOR ? 1 : 3);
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
        enterShop(run, next);
        state = next;
        actions += 1;
        continue;
      }
    }

    break; // boxed in with no safe move left
  }

  closeTrace(run, state);
  return run;
}

interface FloorAggregate {
  reached: number;
  died: number;
  lossPctTotal: number;
  descents: number;
  descendHpTotal: number;
  foughtTotal: number;
  entryMaxHpTotal: number;
  entryLevelTotal: number;
  goldEarnedTotal: number;
  goldSpentTotal: number;
}

interface Summary {
  floors: FloorAggregate[];
  highest: number[];
  wins: number;
  reachedFinal: number;
  beforeEarly: number;
}

function emptyFloors(): FloorAggregate[] {
  return Array.from({ length: FINAL_FLOOR + 1 }, () => ({
    reached: 0,
    died: 0,
    lossPctTotal: 0,
    descents: 0,
    descendHpTotal: 0,
    foughtTotal: 0,
    entryMaxHpTotal: 0,
    entryLevelTotal: 0,
    goldEarnedTotal: 0,
    goldSpentTotal: 0,
  }));
}

function simulate(bot: Bot): Summary {
  const floors = emptyFloors();
  const highest = Array.from({ length: FINAL_FLOOR + 1 }, () => 0);
  let wins = 0;
  let reachedFinal = 0;
  let beforeEarly = 0;

  for (let runIndex = 0; runIndex < RUNS; runIndex += 1) {
    const run = bot(BASE_SEED + runIndex);

    for (const trace of run.trace) {
      const aggregate = floors[trace.floor]!;
      aggregate.reached += 1;
      if (trace.died) aggregate.died += 1;
      const drawdown = Math.max(0, trace.peakHp - trace.minHp);
      aggregate.lossPctTotal += (drawdown / trace.maxHpSeen) * 100;
      if (trace.descended) {
        aggregate.descents += 1;
        aggregate.descendHpTotal += trace.endHp;
      }
      aggregate.foughtTotal += trace.fought;
      aggregate.entryMaxHpTotal += trace.entryMaxHp;
      aggregate.entryLevelTotal += trace.entryLevel;
      aggregate.goldEarnedTotal += trace.goldEarned;
      aggregate.goldSpentTotal += trace.goldSpent;
    }

    if (run.reachedFinal) reachedFinal += 1;
    if (run.won) wins += 1;
    if (run.trace.some((trace) => trace.died && trace.floor < EARLY_DEATH_FLOOR)) beforeEarly += 1;
    highest[run.trace[run.trace.length - 1]!.floor] += 1;
  }

  return { floors, highest, wins, reachedFinal, beforeEarly };
}

function averageLossPct(summary: Summary, floor: number): number {
  const aggregate = summary.floors[floor]!;
  return aggregate.reached === 0 ? 0 : aggregate.lossPctTotal / aggregate.reached;
}

function deathRate(summary: Summary, floor: number): number {
  const aggregate = summary.floors[floor]!;
  return aggregate.reached === 0 ? 0 : aggregate.died / aggregate.reached;
}

function printCurve(): { density: number[]; power: number[] } {
  console.log('\nFloor curve');
  console.log('  Floor  Grid  Monsters  Density  Power');

  const density: number[] = [];
  const power: number[] = [];

  FLOORS.forEach((config, index) => {
    const floor = index + 1;
    const monsters = config.monsters.reduce((sum, entry) => sum + entry.count, 0);
    const totalPower = config.monsters.reduce(
      (sum, entry) => sum + entry.count * MONSTERS[entry.id].power,
      0,
    );
    const share = (monsters / (config.cols * config.rows)) * 100;
    density.push(share);
    power.push(totalPower);
    console.log(
      `  ${String(floor).padStart(5)}  ${config.cols}x${config.rows}  ${String(monsters).padStart(8)}  ${share
        .toFixed(1)
        .padStart(6)}%  ${String(totalPower).padStart(5)}`,
    );
  });

  return { density, power };
}

function printSummary(name: string, summary: Summary): void {
  console.log(`\n${name}`);
  console.log('  (HP lost% is the floor drawdown from its peak HP; Avg HP is at descent)');
  console.log('  Floor  Reached  Died  Death%  HP lost%  Avg HP on descend');
  for (let floor = 1; floor <= FINAL_FLOOR; floor += 1) {
    const aggregate = summary.floors[floor]!;
    const noisy = aggregate.reached < MIN_DEATH_RATE_SAMPLE;
    const rate =
      aggregate.reached === 0
        ? '   -'
        : `${((aggregate.died / aggregate.reached) * 100).toFixed(1)}%${noisy ? '*' : ''}`;
    const loss =
      aggregate.reached === 0
        ? '   -'
        : `${(aggregate.lossPctTotal / aggregate.reached).toFixed(1)}%`;
    const descendHp =
      aggregate.descents === 0
        ? '   -'
        : (aggregate.descendHpTotal / aggregate.descents).toFixed(1);
    console.log(
      `  ${String(floor).padStart(5)}  ${String(aggregate.reached).padStart(7)}  ${String(aggregate.died).padStart(4)}  ${rate.padStart(6)}  ${loss.padStart(7)}  ${String(descendHp).padStart(6)}`,
    );
  }

  const hasNoisyFloors = summary.floors.some(
    (aggregate) => aggregate.reached > 0 && aggregate.reached < MIN_DEATH_RATE_SAMPLE,
  );
  if (hasNoisyFloors) {
    console.log(
      `  * fewer than ${MIN_DEATH_RATE_SAMPLE} runs reached this floor; its death rate is noisy and excluded from the trend check`,
    );
  }
  console.log(`  Chest win rate: ${((summary.wins / RUNS) * 100).toFixed(1)}%`);
  console.log(
    `  Reached floor ${FINAL_FLOOR} alive: ${((summary.reachedFinal / RUNS) * 100).toFixed(1)}%`,
  );
  console.log(
    `  Died before floor ${EARLY_DEATH_FLOOR}: ${((summary.beforeEarly / RUNS) * 100).toFixed(1)}%`,
  );
  console.log(
    `  Floor reached distribution: ${summary.highest
      .slice(1)
      .map((count, index) => `${index + 1}: ${((count / RUNS) * 100).toFixed(1)}%`)
      .join(' · ')}`,
  );
}

function floorMonsterCount(floor: number): number {
  return FLOORS[floor - 1]!.monsters.reduce((sum, entry) => sum + entry.count, 0);
}

function overallFoughtPct(summary: Summary): number {
  let fought = 0;
  let opportunities = 0;
  for (let floor = 1; floor <= FINAL_FLOOR; floor += 1) {
    const aggregate = summary.floors[floor]!;
    fought += aggregate.foughtTotal;
    opportunities += aggregate.reached * floorMonsterCount(floor);
  }
  return opportunities === 0 ? 0 : (fought / opportunities) * 100;
}

function printProgression(summary: Summary): void {
  console.log('\nOracle progression');
  console.log('  Floor  Reached  Fought%  Avg max HP  Avg level');
  for (let floor = 1; floor <= FINAL_FLOOR; floor += 1) {
    const aggregate = summary.floors[floor]!;
    const monsters = floorMonsterCount(floor);
    const foughtPct =
      aggregate.reached === 0 ? 0 : (aggregate.foughtTotal / (aggregate.reached * monsters)) * 100;
    const maxHp = aggregate.reached === 0 ? 0 : aggregate.entryMaxHpTotal / aggregate.reached;
    const level = aggregate.reached === 0 ? 0 : aggregate.entryLevelTotal / aggregate.reached;
    console.log(
      `  ${String(floor).padStart(5)}  ${String(aggregate.reached).padStart(7)}  ${`${foughtPct.toFixed(1)}%`.padStart(7)}  ${maxHp.toFixed(1).padStart(10)}  ${level.toFixed(1).padStart(9)}`,
    );
  }
  console.log(`  Overall monsters fought: ${overallFoughtPct(summary).toFixed(1)}%`);
}

function printEconomy(blind: Summary, oracle: Summary): void {
  console.log(
    '\nShop economy (average gold per reached floor; shop spend is booked to the floor just cleared)',
  );
  console.log('  Floor  Blind +  Blind -  Oracle +  Oracle -');

  const totals = { blindEarned: 0, blindSpent: 0, oracleEarned: 0, oracleSpent: 0 };
  let blindFloors = 0;
  let oracleFloors = 0;

  for (let floor = 1; floor <= FINAL_FLOOR; floor += 1) {
    const blindFloor = blind.floors[floor]!;
    const oracleFloor = oracle.floors[floor]!;
    const earned = (aggregate: FloorAggregate): string =>
      aggregate.reached === 0
        ? '   -'
        : (aggregate.goldEarnedTotal / aggregate.reached).toFixed(1).padStart(6);
    const spent = (aggregate: FloorAggregate): string =>
      aggregate.reached === 0
        ? '   -'
        : (aggregate.goldSpentTotal / aggregate.reached).toFixed(1).padStart(6);

    console.log(
      `  ${String(floor).padStart(5)}  ${earned(blindFloor)}  ${spent(blindFloor)}  ${earned(oracleFloor)}  ${spent(oracleFloor)}`,
    );

    totals.blindEarned += blindFloor.goldEarnedTotal;
    totals.blindSpent += blindFloor.goldSpentTotal;
    totals.oracleEarned += oracleFloor.goldEarnedTotal;
    totals.oracleSpent += oracleFloor.goldSpentTotal;
    blindFloors += blindFloor.reached;
    oracleFloors += oracleFloor.reached;
  }

  const avg = (total: number, floors: number): string =>
    floors === 0 ? '-' : (total / floors).toFixed(1);
  console.log(
    `  Overall: Blind +${avg(totals.blindEarned, blindFloors)}/-${avg(totals.blindSpent, blindFloors)} · ` +
      `Oracle +${avg(totals.oracleEarned, oracleFloors)}/-${avg(totals.oracleSpent, oracleFloors)} per reached floor`,
  );
}

function printShopImpact(name: string, noShop: Summary, shopping: Summary): void {
  const pct = (value: number): string => `${((value / RUNS) * 100).toFixed(1)}%`;
  console.log(
    `  ${name.padEnd(6)} chest win ${pct(noShop.wins)} → ${pct(shopping.wins)} | ` +
      `floor 10 ${pct(noShop.reachedFinal)} → ${pct(shopping.reachedFinal)} | ` +
      `died before floor ${EARLY_DEATH_FLOOR} ${pct(noShop.beforeEarly)} → ${pct(shopping.beforeEarly)}`,
  );
}

const started = Date.now();
console.log(`Flip Dungeon balance sim — ${RUNS} seeded runs per bot (seeds ${BASE_SEED}+n)`);

const { density, power } = printCurve();
const blind = simulate((seed) => playBlind(seed, blindShop));
const oracle = simulate((seed) => playOracle(seed, oracleShop));
const blindNoShop = simulate((seed) => playBlind(seed, null));
const oracleNoShop = simulate((seed) => playOracle(seed, null));
printSummary('Blind bot', blind);
printSummary('Oracle bot', oracle);
printProgression(oracle);
printEconomy(blind, oracle);
console.log('\nShop impact (same seeds, purchases disabled → bot policy)');
printShopImpact('Blind', blindNoShop, blind);
printShopImpact('Oracle', oracleNoShop, oracle);

const blindFloor1 = deathRate(blind, 1);
const blindBeforeEarly = blind.beforeEarly / RUNS;
const blindWinRate = blind.wins / RUNS;
const blindRates = blind.floors
  .slice(1)
  .map((aggregate, index) => ({
    floor: index + 1,
    reached: aggregate.reached,
    rate: deathRate(blind, index + 1),
  }))
  .filter((entry) => entry.reached >= MIN_DEATH_RATE_SAMPLE)
  .map((entry) => entry.rate);
const blindRising = blindRates.every(
  (rate, index) => index === 0 || rate >= blindRates[index - 1]!,
);
const oracleWinRate = oracle.wins / RUNS;
const oracleFloor1 = averageLossPct(oracle, 1);
const oracleLate = [8, 9, 10].map((floor) => averageLossPct(oracle, floor));

const floor1DensityOk = density[0]! >= 14 && density[0]! <= 16;
const floor10DensityOk = density[FINAL_FLOOR - 1]! >= 24 && density[FINAL_FLOOR - 1]! <= 26.5;
const densityRising = density.every((value, index) => index === 0 || value >= density[index - 1]!);
const powerRising = power.every((value, index) => index === 0 || value > power[index - 1]!);

const oracleFoughtPct = overallFoughtPct(oracle);
const typesOk = FLOORS.every((config) => config.monsters.length >= 3);
const lowPowerOk = FLOORS.slice(3).every((config) =>
  config.monsters.some((entry) => MONSTERS[entry.id].power <= 3),
);
const powerRatios = power.slice(1).map((value, index) => value / power[index]!);
const powerCapOk = powerRatios.every((ratio) => ratio <= 1.6);
const potionsOk = FLOORS.every((config) => config.items.potion >= 1);

type CheckKind = 'hard' | 'soft';

const checks: [string, boolean, string, CheckKind][] = [
  ['Density starts near 15%', floor1DensityOk, `${density[0]!.toFixed(1)}%`, 'hard'],
  [
    'Density reaches ~25% by floor 10',
    floor10DensityOk,
    `${density[FINAL_FLOOR - 1]!.toFixed(1)}%`,
    'hard',
  ],
  [
    'Density never falls',
    densityRising,
    density.map((value) => value.toFixed(1)).join(' → '),
    'hard',
  ],
  ['Total power rises every floor', powerRising, power.join(' → '), 'hard'],
  [
    'Every floor has >=3 monster types',
    typesOk,
    FLOORS.map((config, index) => `${index + 1}:${config.monsters.length}`).join(' '),
    'hard',
  ],
  [
    'Floors 4+ include a monster with power <=3',
    lowPowerOk,
    FLOORS.slice(3)
      .map(
        (config, index) =>
          `${index + 4}:${config.monsters.some((entry) => MONSTERS[entry.id].power <= 3) ? 'ok' : 'none'}`,
      )
      .join(' '),
    'hard',
  ],
  [
    'Power never exceeds 1.6x the previous floor',
    powerCapOk,
    powerRatios.map((ratio, index) => `${index + 1}->${index + 2} ${ratio.toFixed(2)}x`).join(' '),
    'hard',
  ],
  [
    'Every floor has at least 1 potion',
    potionsOk,
    FLOORS.map((config) => config.items.potion).join(' '),
    'hard',
  ],
  [
    'Oracle fights at least 40% of monsters overall',
    oracleFoughtPct >= 40,
    `${oracleFoughtPct.toFixed(1)}%`,
    'hard',
  ],
  [
    'Blind dies on floor 1 at most 25%',
    blindFloor1 <= 0.25,
    `${(blindFloor1 * 100).toFixed(1)}%`,
    'hard',
  ],
  [
    `Blind per-floor death rate never falls (n>=${MIN_DEATH_RATE_SAMPLE})`,
    blindRising,
    blindRates.map((rate) => `${(rate * 100).toFixed(1)}%`).join(' → '),
    'hard',
  ],
  [
    `Blind dies before floor ${EARLY_DEATH_FLOOR} at least 80%`,
    blindBeforeEarly >= 0.8,
    `${(blindBeforeEarly * 100).toFixed(1)}%`,
    'soft',
  ],
  [
    'Blind chest win rate under 1%',
    blindWinRate < 0.01,
    `${(blindWinRate * 100).toFixed(1)}%`,
    'soft',
  ],
  [
    'Oracle chest win rate at least 85%',
    oracleWinRate >= 0.85,
    `${(oracleWinRate * 100).toFixed(1)}%`,
    'soft',
  ],
  [
    'Oracle floor 1 HP loss ~20%',
    oracleFloor1 >= 10 && oracleFloor1 <= 30,
    `${oracleFloor1.toFixed(1)}%`,
    'soft',
  ],
  [
    'Oracle floors 8–10 HP loss >= 50%',
    oracleLate.every((value) => value >= 50),
    oracleLate.map((value) => `${value.toFixed(1)}%`).join(' → '),
    'soft',
  ],
];

console.log('\nBalance checks (PASS/FAIL = hard guardrail, INFO = accepted soft target)');
for (const [label, pass, detail, kind] of checks) {
  const status = kind === 'soft' ? 'INFO' : pass ? 'PASS' : 'FAIL';
  console.log(`  ${status}  ${label}: ${detail}`);
}
console.log(`\nCompleted in ${((Date.now() - started) / 1000).toFixed(1)}s`);
