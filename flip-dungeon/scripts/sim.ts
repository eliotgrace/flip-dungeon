import {
  DIFFICULTIES,
  DIFFICULTY_ORDER,
  FINAL_FLOOR,
  SCROLL_RADIUS,
  getFloorConfigForDifficulty,
  hasShopAfter,
  hasShopLater,
  scrollCarryCap,
} from '../src/config';
import { buy, createRun, descend, leaveShop, reveal, useScroll } from '../src/game/actions';
import { currentMonsterPower, getArea, getNeighbours, hydraHeadsAlive } from '../src/game/board';
import {
  dragonIsAwake,
  resolveDamage,
  shopOfferBlockReason,
  shopOffersFor,
} from '../src/game/progression';
import { mulberry32, type Rng } from '../src/game/rng';
import type { Difficulty, GameState, ItemId, ShopOfferId } from '../src/game/types';

/**
 * Difficulty balance simulator for `npm run sim`.
 *
 * Runs the blind and oracle bots on every difficulty preset and prints the
 * metrics used to judge the mode targets. The bots use only pure game actions.
 */

const RUNS = 1000;
const BASE_SEED = 1_000_003;
const MAX_ACTIONS = 5000;
const EARLY_DEATH_FLOOR = 6;
const MIN_SAMPLE = 50;

interface FloorTrace {
  floor: number;
  peakHp: number;
  minHp: number;
  maxHpSeen: number;
  startSlain: number;
  fought: number;
  endHp: number;
  descended: boolean;
  died: boolean;
}

interface BotRun {
  trace: FloorTrace[];
  reachedFinal: boolean;
  won: boolean;
  bossSeen: boolean;
  bossLevel: number;
  bossHp: number;
  bossMaxHp: number;
  bossExchanges: number;
}

type Bot = (seed: number) => BotRun;
type ShopPolicy = (state: GameState, rng: Rng) => GameState;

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
    startSlain: state.stats.monstersSlain,
    fought: 0,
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

function closeTrace(run: BotRun, state: GameState): void {
  observe(run, state);
  const current = run.trace[run.trace.length - 1]!;
  current.endHp = state.player.hp;
  if (state.status === 'dead') current.died = true;
  run.won = state.status === 'won';
}

/** The floor is finished; the shop that follows still belongs to its trace. */
function enterShop(run: BotRun, state: GameState): void {
  const current = run.trace[run.trace.length - 1]!;
  current.endHp = state.player.hp;
  current.descended = true;
}

/** Close the shop-spending floor and start the trace for the new floor. */
function leaveShopRun(run: BotRun, next: GameState): void {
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
    if (
      tile.content.item === 'scroll' &&
      state.player.scrolls >= scrollCarryCap(state.difficulty) &&
      !hasShopLater(state.difficulty, state.floor)
    ) {
      continue;
    }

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

    const power =
      content.monster === 'hydraHead'
        ? currentMonsterPower(state.tiles, 'hydraHead', state.difficulty)
        : content.power;
    const { damage } = resolveDamage(power, state.player.shield);
    if (state.player.hp - damage < minHpAfter) continue;

    if (power < bestPower) {
      bestPower = power;
      best = index;
    }
  }

  return best;
}

function findRevealedBoss(state: GameState): number {
  return state.tiles.findIndex(
    (tile) =>
      tile.revealed &&
      tile.content.kind === 'monster' &&
      (tile.content.monster === 'dragon' || tile.content.monster === 'hydraBody') &&
      tile.content.alive,
  );
}

function bossIsFightable(state: GameState, index: number): boolean {
  const content = state.tiles[index]?.content;
  if (content?.kind !== 'monster' || !content.alive) return false;
  if (content.monster !== 'dragon' && content.monster !== 'hydraBody') return false;
  return content.monster !== 'hydraBody' || hydraHeadsAlive(state.tiles) === 0;
}

/**
 * Reveal a hidden final boss when the safe room is exhausted. The Easy Dragon
 * must be a survivable hit; multi-turn bosses are safe to reveal because the
 * next tap starts the exchange.
 */
function chooseBossReveal(state: GameState): number {
  for (const index of frontierIndices(state)) {
    const content = state.tiles[index]!.content;
    if (content.kind !== 'monster' || !content.alive) continue;
    if (content.monster === 'hydraBody') return index;
    if (content.monster !== 'dragon') continue;
    if (content.bossMaxHp !== undefined) return index;

    const { damage } = resolveDamage(content.power, state.player.shield);
    if (state.player.hp - damage > 0) return index;
  }
  return -1;
}

function recordBossEntry(run: BotRun, state: GameState): void {
  if (run.bossSeen) return;
  run.bossSeen = true;
  run.bossLevel = state.player.level;
  run.bossHp = state.player.hp;
  run.bossMaxHp = state.player.maxHp;
}

/** Scroll target that opens the most hidden safe ground (or the stairs). */
function chooseScrollTarget(state: GameState): number {
  // The oracle knows the floor. If a potion is still hidden, reveal it first.
  const hiddenPotion = state.tiles.findIndex(
    (tile) =>
      !tile.revealed &&
      tile.mark === null &&
      tile.content.kind === 'item' &&
      tile.content.item === 'potion',
  );
  if (hiddenPotion >= 0) return hiddenPotion;

  let best = -1;
  let bestScore = 0;

  for (const index of frontierIndices(state)) {
    if (state.tiles[index]!.content.kind !== 'monster') continue;

    let score = 0;
    for (const areaIndex of getArea(index, state.width, state.height, SCROLL_RADIUS)) {
      const tile = state.tiles[areaIndex]!;
      if (tile.revealed || tile.mark !== null) continue;
      if (tile.content.kind !== 'monster') score += 1;
      if (tile.content.kind === 'item' && tile.content.item === 'potion') score += 20;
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
  if (hasShopAfter(next.difficulty, next.floor)) {
    if (next.player.hp < next.player.maxHp / 2) next = buyIfPossible(next, 'potion');
    next = buyIfPossible(next, 'shield');
    next = buyIfPossible(next, 'maxHp');
    next = buyIfPossible(next, 'scroll');
  }
  return leaveShop(next).state;
}

/** Blind policy: spend on a random affordable offer until nothing is left. */
function blindShop(state: GameState, rng: Rng): GameState {
  let next = state;

  if (hasShopAfter(next.difficulty, next.floor)) {
    while (next.status === 'shop') {
      const affordable = shopOffersFor(next.difficulty).filter(
        (offer) => shopOfferBlockReason(next, offer) === null,
      );
      if (affordable.length === 0) break;

      const offer = affordable[Math.floor(rng() * affordable.length)]!;
      const bought = buy(next, offer.id).state;
      if (bought === next) break;
      next = bought;
    }
  }

  return leaveShop(next).state;
}

function playBlind(runSeed: number, difficulty: Difficulty): BotRun {
  const rng = mulberry32((runSeed ^ 0x27d4eb2f) >>> 0);
  const shopRng = mulberry32((runSeed ^ 0x9e3779b9) >>> 0);
  return playBot(runSeed, difficulty, rng, shopRng, (state, shop) => blindShop(state, shop));
}

function playOracle(runSeed: number, difficulty: Difficulty): BotRun {
  const rng = mulberry32((runSeed ^ 0x85ebca6b) >>> 0);
  return playBot(runSeed, difficulty, rng, null, (state) => oracleShop(state));
}

function playBot(
  runSeed: number,
  difficulty: Difficulty,
  rng: Rng,
  shopRng: Rng | null,
  shop: ShopPolicy,
): BotRun {
  let state = createRun(runSeed, 1, difficulty);
  const run: BotRun = {
    trace: [newTrace(1, state)],
    reachedFinal: false,
    won: false,
    bossSeen: false,
    bossLevel: 0,
    bossHp: 0,
    bossMaxHp: 0,
    bossExchanges: 0,
  };
  let actions = 0;
  const isOracle = shopRng === null;

  while (state.status !== 'dead' && state.status !== 'won' && actions < MAX_ACTIONS) {
    observe(run, state);

    if (state.status === 'awaitingFirstTap') {
      state = reveal(state, Math.floor(rng() * state.tiles.length)).state;
      actions += 1;
      continue;
    }

    if (state.status === 'shop') {
      const next = shop(state, shopRng ?? rng);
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

    if (isOracle) {
      if (state.floor === FINAL_FLOOR) {
        const boss = findRevealedBoss(state);
        if (boss >= 0 && bossIsFightable(state, boss) && dragonIsAwake(state)) {
          recordBossEntry(run, state);
          run.bossExchanges += 1;
          state = reveal(state, boss).state;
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

      if (state.floor === FINAL_FLOOR) {
        const boss = findRevealedBoss(state);
        if (boss >= 0 && bossIsFightable(state, boss)) {
          recordBossEntry(run, state);
          run.bossExchanges += 1;
          state = reveal(state, boss).state;
          actions += 1;
          continue;
        }

        const bossReveal = chooseBossReveal(state);
        if (bossReveal >= 0) {
          const content = state.tiles[bossReveal]!.content;
          if (
            content.kind === 'monster' &&
            content.monster === 'dragon' &&
            content.bossMaxHp === undefined
          ) {
            recordBossEntry(run, state);
            run.bossExchanges += 1;
          }
          state = reveal(state, bossReveal).state;
          actions += 1;
          continue;
        }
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
    } else {
      const stairs = findRevealedStairs(state);
      if (stairs >= 0) {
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

    break; // boxed in with no safe move left
  }

  closeTrace(run, state);
  return run;
}

interface FloorAggregate {
  reached: number;
  died: number;
  lossPctTotal: number;
  foughtTotal: number;
}

interface Summary {
  floors: FloorAggregate[];
  highest: number[];
  wins: number;
  beforeEarly: number;
  bossSamples: number;
  bossLevelTotal: number;
  bossHpTotal: number;
  bossExchangesTotal: number;
}

function emptyFloors(): FloorAggregate[] {
  return Array.from({ length: FINAL_FLOOR + 1 }, () => ({
    reached: 0,
    died: 0,
    lossPctTotal: 0,
    foughtTotal: 0,
  }));
}

function simulate(bot: Bot): Summary {
  const floors = emptyFloors();
  const highest = Array.from({ length: FINAL_FLOOR + 1 }, () => 0);
  let wins = 0;
  let beforeEarly = 0;
  let bossSamples = 0;
  let bossLevelTotal = 0;
  let bossHpTotal = 0;
  let bossExchangesTotal = 0;

  for (let runIndex = 0; runIndex < RUNS; runIndex += 1) {
    const run = bot(BASE_SEED + runIndex);

    for (const trace of run.trace) {
      const aggregate = floors[trace.floor]!;
      aggregate.reached += 1;
      if (trace.died) aggregate.died += 1;
      const drawdown = Math.max(0, trace.peakHp - trace.minHp);
      aggregate.lossPctTotal += (drawdown / trace.maxHpSeen) * 100;
      aggregate.foughtTotal += trace.fought;
    }

    if (run.won) wins += 1;
    if (run.trace.some((trace) => trace.died && trace.floor < EARLY_DEATH_FLOOR)) beforeEarly += 1;
    highest[run.trace[run.trace.length - 1]!.floor] += 1;
    if (run.bossSeen) {
      bossSamples += 1;
      bossLevelTotal += run.bossLevel;
      bossHpTotal += run.bossHp;
      bossExchangesTotal += run.bossExchanges;
    }
  }

  return {
    floors,
    highest,
    wins,
    beforeEarly,
    bossSamples,
    bossLevelTotal,
    bossHpTotal,
    bossExchangesTotal,
  };
}

function averageLossPct(summary: Summary, floor: number): number {
  const aggregate = summary.floors[floor]!;
  return aggregate.reached === 0 ? 0 : aggregate.lossPctTotal / aggregate.reached;
}

function deathRate(summary: Summary, floor: number): number {
  const aggregate = summary.floors[floor]!;
  return aggregate.reached === 0 ? 0 : aggregate.died / aggregate.reached;
}

function medianFloor(summary: Summary): number {
  const target = Math.ceil(RUNS / 2);
  let cumulative = 0;
  for (let floor = 1; floor <= FINAL_FLOOR; floor += 1) {
    cumulative += summary.highest[floor]!;
    if (cumulative >= target) return floor;
  }
  return FINAL_FLOOR;
}

function floorMonsterCount(difficulty: Difficulty, floor: number): number {
  return getFloorConfigForDifficulty(difficulty, floor).monsters.reduce(
    (sum, entry) => sum + entry.count,
    0,
  );
}

function overallFoughtPct(difficulty: Difficulty, summary: Summary): number {
  let fought = 0;
  let opportunities = 0;
  for (let floor = 1; floor <= FINAL_FLOOR; floor += 1) {
    const aggregate = summary.floors[floor]!;
    fought += aggregate.foughtTotal;
    opportunities += aggregate.reached * floorMonsterCount(difficulty, floor);
  }
  return opportunities === 0 ? 0 : (fought / opportunities) * 100;
}

function lateLossPct(summary: Summary): number {
  const floors = [8, 9, 10].map((floor) => averageLossPct(summary, floor));
  return floors.reduce((sum, value) => sum + value, 0) / floors.length;
}

interface ModeResult {
  difficulty: Difficulty;
  blind: Summary;
  oracle: Summary;
  winRate: number;
  median: number;
  lateLoss: number;
  fought: number;
}

function runMode(difficulty: Difficulty): ModeResult {
  const blind = simulate((seed) => playBlind(seed, difficulty));
  const oracle = simulate((seed) => playOracle(seed, difficulty));
  return {
    difficulty,
    blind,
    oracle,
    winRate: oracle.wins / RUNS,
    median: medianFloor(blind),
    lateLoss: lateLossPct(oracle),
    fought: overallFoughtPct(difficulty, oracle),
  };
}

function averageBossStat(summary: Summary, total: number): number {
  return summary.bossSamples === 0 ? 0 : total / summary.bossSamples;
}

function printBossTable(results: ModeResult[]): void {
  console.log(`\nBoss metrics (oracle, ${RUNS} runs per mode)`);
  console.log('  Mode    Boss samples  Avg level  Avg HP  Avg exchanges');
  for (const result of results) {
    const summary = result.oracle;
    const level = averageBossStat(summary, summary.bossLevelTotal);
    const hp = averageBossStat(summary, summary.bossHpTotal);
    const exchanges = averageBossStat(summary, summary.bossExchangesTotal);
    console.log(
      `  ${DIFFICULTIES[result.difficulty].name.padEnd(7)} ${String(summary.bossSamples).padStart(12)}  ${level.toFixed(1).padStart(9)}  ${hp.toFixed(1).padStart(6)}  ${exchanges.toFixed(1).padStart(13)}`,
    );
  }
}

function printPresets(): void {
  console.log('\nDifficulty presets');
  console.log(
    '  Mode    Shops       Gold  Prices  Potions   Scrolls        Extra monsters        Heal  HP  Boss',
  );
  for (const difficulty of DIFFICULTY_ORDER) {
    const preset = DIFFICULTIES[difficulty];
    const shops =
      preset.shopFloors === 'all'
        ? 'all'
        : preset.shopFloors.map((floor) => String(floor)).join(',');
    const potions =
      preset.potionModifier === 'base'
        ? 'base'
        : preset.potionModifier === 'minus-one'
          ? 'base-1'
          : 'half';
    const scrolls = preset.boardScrolls === 'none' ? 'none' : 'base';
    const extra =
      preset.extraMonsters === 'none'
        ? 'none'
        : preset.extraMonsters === 'weakest-early'
          ? '+1 weak (1-3)'
          : preset.extraMonsters === 'percent-15'
            ? '+15%'
            : '+25%';
    const boss =
      difficulty === 'hell'
        ? `Hydra ${preset.hydraBossHp}hp/${preset.hydraBodyPower}dmg`
        : `Dragon ${preset.dragonBossHp > 0 ? `${preset.dragonBossHp}hp` : '1-hit'}/${preset.dragonPower}dmg`;
    console.log(
      `  ${preset.name.padEnd(7)} ${shops.padEnd(10)}  ${preset.goldMultiplier.toFixed(2)}  ${preset.shopPriceMultiplier.toFixed(2)}    ${potions.padEnd(8)}  ${scrolls.padEnd(8)} (cap ${preset.scrollCap})  ${extra.padEnd(20)}  ${preset.levelUpHeal}     ${preset.startingHp}   ${boss}`,
    );
  }
}

function printSummaryTable(results: ModeResult[]): void {
  console.log(`\nDifficulty results (${RUNS} seeded runs per bot)`);
  console.log('  Mode    Oracle win  Blind median floor  Oracle HP lost 8-10  Oracle fought');
  for (const result of results) {
    console.log(
      `  ${DIFFICULTIES[result.difficulty].name.padEnd(7)} ${`${(result.winRate * 100).toFixed(1)}%`.padStart(10)}  ${String(result.median).padStart(17)}  ${`${result.lateLoss.toFixed(1)}%`.padStart(19)}  ${`${result.fought.toFixed(1)}%`.padStart(13)}`,
    );
  }
}

function printEarlyDeathRates(results: ModeResult[]): void {
  console.log('\nEarly pressure (blind)');
  console.log('  Mode    Died before floor 6  Floor-1 death  Floor-10 death (n>=50)');
  for (const result of results) {
    const blind = result.blind;
    const floor1 = deathRate(blind, 1);
    const floor10 = blind.floors[10]!.reached >= MIN_SAMPLE ? deathRate(blind, 10) : null;
    console.log(
      `  ${DIFFICULTIES[result.difficulty].name.padEnd(7)} ${`${((blind.beforeEarly / RUNS) * 100).toFixed(1)}%`.padStart(22)}  ${`${(floor1 * 100).toFixed(1)}%`.padStart(14)}  ${(floor10 === null ? '-' : `${(floor10 * 100).toFixed(1)}%`).padStart(25)}`,
    );
  }
}

function targetVerdicts(results: ModeResult[]): void {
  const byDifficulty = new Map(results.map((result) => [result.difficulty, result]));
  const easy = byDifficulty.get('easy')!;
  const normal = byDifficulty.get('normal')!;
  const hard = byDifficulty.get('hard')!;
  const hell = byDifficulty.get('hell')!;

  const rows: [string, boolean, string][] = [
    ['Easy oracle wins about 100%', easy.winRate >= 0.98, `${(easy.winRate * 100).toFixed(1)}%`],
    ['Normal oracle wins >= 90%', normal.winRate >= 0.9, `${(normal.winRate * 100).toFixed(1)}%`],
    [
      'Hard oracle wins 60-80%',
      hard.winRate >= 0.6 && hard.winRate <= 0.8,
      `${(hard.winRate * 100).toFixed(1)}%`,
    ],
    [
      'Hell oracle wins 25-50%',
      hell.winRate >= 0.25 && hell.winRate <= 0.5,
      `${(hell.winRate * 100).toFixed(1)}%`,
    ],
    [
      'Each mode is strictly harder',
      easy.winRate > normal.winRate && normal.winRate > hard.winRate && hard.winRate > hell.winRate,
      `${(easy.winRate * 100).toFixed(1)} > ${(normal.winRate * 100).toFixed(1)} > ${(hard.winRate * 100).toFixed(1)} > ${(hell.winRate * 100).toFixed(1)}`,
    ],
  ];

  console.log('\nDifficulty targets (INFO)');
  for (const [label, pass, detail] of rows) {
    console.log(`  INFO  ${pass ? 'met' : 'miss'}  ${label}: ${detail}`);
  }
}

const started = Date.now();
console.log(`Flip Dungeon difficulty sim — ${RUNS} seeded runs per bot per difficulty`);
printPresets();
const results = DIFFICULTY_ORDER.map((difficulty) => runMode(difficulty));
printSummaryTable(results);
printBossTable(results);
printEarlyDeathRates(results);
targetVerdicts(results);
console.log(`\nCompleted in ${((Date.now() - started) / 1000).toFixed(1)}s`);
