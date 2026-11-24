import {
  ACHIEVEMENTS,
  ACHIEVEMENT_ORDER,
  CLASS_ORDER,
  CLASSES,
  DIFFICULTIES,
  DIFFICULTY_ORDER,
  FINAL_FLOOR,
  RELIC_ORDER,
  RELICS,
  SCROLL_RADIUS,
  getFloorConfigForDifficulty,
  hasShopAfter,
  hasShopLater,
  scrollCarryCap,
  totalUnlockCost,
} from '../src/config';
import {
  buy,
  chooseRelic,
  createRun,
  descend,
  leaveShop,
  reveal,
  useScroll,
} from '../src/game/actions';
import { gemBreakdown } from '../src/game/meta';
import { currentMonsterPower, getArea, getNeighbours, hydraHeadsAlive } from '../src/game/board';
import {
  dragonIsAwake,
  resolveDamage,
  shopOfferBlockReason,
  shopOffersFor,
} from '../src/game/progression';
import { mulberry32, type Rng } from '../src/game/rng';
import type {
  ClassId,
  Difficulty,
  GameState,
  ItemId,
  RelicId,
  ShopOfferId,
} from '../src/game/types';

/**
 * Difficulty balance simulator for `npm run sim`.
 *
 * Runs the blind and oracle bots on every difficulty preset and prints the
 * metrics used to judge the mode targets. The bots use only pure game actions.
 */

const ENV = (globalThis as { process?: { env?: Record<string, string> } }).process?.env ?? {};
const RUNS =
  ENV.SIM_RUNS && /^\d+$/.test(ENV.SIM_RUNS) && Number(ENV.SIM_RUNS) > 0
    ? Number(ENV.SIM_RUNS)
    : 1000;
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
  gems: number;
  gold: number;
}

interface RunLoadout {
  classId: ClassId;
  relics: RelicId[];
  relicPool: RelicId[];
}

type Bot = (seed: number) => BotRun;
type ShopPolicy = (state: GameState, rng: Rng) => GameState;

const ALL_RELICS: readonly RelicId[] = [...RELIC_ORDER];

const ORACLE_RELIC_PRIORITY: readonly RelicId[] = [
  'vampireFang',
  'ironSkin',
  'scholarsQuill',
  'luckyCoin',
  'berserkersTotem',
  'glassSword',
  'misersPouch',
  'seersMonocle',
  'alchemistsFlask',
  'treasureMap',
  'bandolier',
  'cursedIdol',
];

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
  run.gems = gemBreakdown(state).total;
  run.gold = state.player.gold;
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
      state.player.scrolls >= scrollCarryCap(state.difficulty, state.relics) &&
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
    if (next.player.shield < 4) next = buyIfPossible(next, 'shield');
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

function playBlind(runSeed: number, difficulty: Difficulty, loadout: RunLoadout): BotRun {
  const rng = mulberry32((runSeed ^ 0x27d4eb2f) >>> 0);
  const shopRng = mulberry32((runSeed ^ 0x9e3779b9) >>> 0);
  return playBot(
    runSeed,
    difficulty,
    rng,
    shopRng,
    (state, shop) => blindShop(state, shop),
    loadout,
  );
}

function playOracle(runSeed: number, difficulty: Difficulty, loadout: RunLoadout): BotRun {
  const rng = mulberry32((runSeed ^ 0x85ebca6b) >>> 0);
  return playBot(runSeed, difficulty, rng, null, (state) => oracleShop(state), loadout);
}

function playBot(
  runSeed: number,
  difficulty: Difficulty,
  rng: Rng,
  shopRng: Rng | null,
  shop: ShopPolicy,
  loadout: RunLoadout,
): BotRun {
  let state = createRun(runSeed, 1, difficulty, {
    classId: loadout.classId,
    relics: loadout.relics,
    relicPool: loadout.relicPool,
  });
  const run: BotRun = {
    trace: [newTrace(1, state)],
    reachedFinal: false,
    won: false,
    bossSeen: false,
    bossLevel: 0,
    bossHp: 0,
    bossMaxHp: 0,
    bossExchanges: 0,
    gems: 0,
    gold: 0,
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

    if (state.status === 'shop' && state.relicChoice) {
      const offers = state.relicChoice.offers;
      const pick = isOracle
        ? (ORACLE_RELIC_PRIORITY.find((id) => offers.includes(id)) ?? offers[0]!)
        : offers[Math.floor(rng() * offers.length)]!;
      state = chooseRelic(state, pick).state;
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
  gemsTotal: number;
  floorTotal: number;
  goldTotal: number;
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
  let gemsTotal = 0;
  let floorTotal = 0;
  let goldTotal = 0;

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
    gemsTotal += run.gems;
    floorTotal += run.trace[run.trace.length - 1]!.floor;
    goldTotal += run.gold;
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
    gemsTotal,
    floorTotal,
    goldTotal,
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

function runMode(difficulty: Difficulty, loadout: RunLoadout): ModeResult {
  const blind = simulate((seed) => playBlind(seed, difficulty, loadout));
  const oracle = simulate((seed) => playOracle(seed, difficulty, loadout));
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

function loadout(
  classId: ClassId = 'adventurer',
  relics: RelicId[] = [],
  relicPool: RelicId[] = [],
): RunLoadout {
  return { classId, relics, relicPool };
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

function bestClassFor(classes: ClassRow[]): ClassId {
  return [...classes].sort((a, b) => b.hard + b.hell - (a.hard + a.hell))[0]!.classId;
}

function printUnlockedComparison(
  baseline: ModeResult[],
  unlocked: ModeResult[],
  bestClass: ClassId,
): void {
  console.log('\nDifficulty with everything unlocked (INFO only)');
  console.log(`  Best class: ${CLASSES[bestClass].name}; oracle picks 2 relics`);
  console.log('  Mode    Baseline  Unlocked');
  for (const result of baseline) {
    const other = unlocked.find((entry) => entry.difficulty === result.difficulty)!;
    console.log(
      `  ${DIFFICULTIES[result.difficulty].name.padEnd(7)} ${`${(result.winRate * 100).toFixed(1)}%`.padStart(8)}  ${`${(other.winRate * 100).toFixed(1)}%`.padStart(8)}`,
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

function averageGems(summary: Summary): number {
  return summary.gemsTotal / RUNS;
}

function netUnlockCost(): number {
  const achievementGems = ACHIEVEMENT_ORDER.reduce((sum, id) => sum + ACHIEVEMENTS[id].reward, 0);
  return Math.max(0, totalUnlockCost() - achievementGems);
}

function printGemTable(results: ModeResult[]): void {
  console.log(`\nGem economy (${RUNS} runs per mode)`);
  console.log('  Mode    Oracle gems  Blind gems');
  for (const result of results) {
    console.log(
      `  ${DIFFICULTIES[result.difficulty].name.padEnd(7)} ${averageGems(result.oracle).toFixed(1).padStart(12)}  ${averageGems(result.blind).toFixed(1).padStart(9)}`,
    );
  }
  const normal = results.find((result) => result.difficulty === 'normal')!;
  const average = averageGems(normal.blind);
  const runs = average > 0 ? Math.ceil(netUnlockCost() / average) : Infinity;
  console.log(
    `  Unlock cost ${totalUnlockCost()} 💎, ${netUnlockCost()} after achievement rewards · about ${Number.isFinite(runs) ? runs : '—'} typical (blind Normal) runs`,
  );
}

interface ClassRow {
  classId: ClassId;
  normal: number;
  hard: number;
  hell: number;
  avgFloor: number;
  avgGold: number;
}

function printClassTable(): ClassRow[] {
  const rows: ClassRow[] = [];
  console.log('\nClass win rates (oracle, no run relics)');
  console.log('  Class      Normal  Hard  Hell  Avg floor  Avg gold');
  for (const classId of CLASS_ORDER) {
    const normal = runMode('normal', loadout(classId));
    const hard = runMode('hard', loadout(classId));
    const hell = runMode('hell', loadout(classId));
    const avgFloor =
      (normal.oracle.floorTotal + hard.oracle.floorTotal + hell.oracle.floorTotal) / (RUNS * 3);
    const avgGold =
      (normal.oracle.goldTotal + hard.oracle.goldTotal + hell.oracle.goldTotal) / (RUNS * 3);
    rows.push({
      classId,
      normal: normal.winRate,
      hard: hard.winRate,
      hell: hell.winRate,
      avgFloor,
      avgGold,
    });
    console.log(
      `  ${CLASSES[classId].name.padEnd(10)} ${`${(normal.winRate * 100).toFixed(1)}%`.padStart(6)}  ${`${(hard.winRate * 100).toFixed(1)}%`.padStart(4)}  ${`${(hell.winRate * 100).toFixed(1)}%`.padStart(4)}  ${avgFloor.toFixed(1).padStart(9)}  ${avgGold.toFixed(1).padStart(8)}`,
    );
  }
  return rows;
}

interface RelicRow {
  relicId: RelicId;
  winRate: number;
  delta: number;
  gems: number;
}

function printRelicTable(): RelicRow[] {
  const baseline = runMode('hard', loadout()).winRate;
  const rows: RelicRow[] = [];
  console.log('\nRelic impact (oracle, Hard, acquired at floor 3)');
  console.log('  Relic              Win     Δ vs none  Gems/run');
  for (const relicId of RELIC_ORDER) {
    const result = runMode('hard', loadout('adventurer', [], [relicId]));
    const delta = (result.winRate - baseline) * 100;
    const gems = result.oracle.gemsTotal / RUNS;
    rows.push({ relicId, winRate: result.winRate, delta, gems });
    console.log(
      `  ${RELICS[relicId].name.padEnd(18)} ${`${(result.winRate * 100).toFixed(1)}%`.padStart(6)}  ${`${delta >= 0 ? '+' : ''}${delta.toFixed(1)}pp`.padStart(9)}  ${gems.toFixed(1).padStart(8)}`,
    );
  }
  return rows;
}

const COMBAT_ECONOMY_RELICS: readonly RelicId[] = [
  'vampireFang',
  'luckyCoin',
  'ironSkin',
  'scholarsQuill',
  'glassSword',
  'alchemistsFlask',
  'misersPouch',
  'bandolier',
  'berserkersTotem',
];

const INFORMATION_RELICS: readonly RelicId[] = ['seersMonocle', 'treasureMap'];

function metaVerdicts(classes: ClassRow[], relics: RelicRow[], gemRuns: number): void {
  const adventurer = classes.find((row) => row.classId === 'adventurer')!;
  const classRangeMisses = classes
    .filter((row) => row.classId !== 'adventurer')
    .flatMap((row) =>
      (['hard', 'hell'] as const)
        .filter((mode) => Math.abs(row[mode] - adventurer[mode]) > 0.12)
        .map(
          (mode) =>
            `${CLASSES[row.classId].name} ${mode} ${(row[mode] * 100).toFixed(1)}% vs ${(adventurer[mode] * 100).toFixed(1)}%`,
        ),
    );

  const classImpactMisses = classes
    .filter((row) => row.classId !== 'adventurer')
    .filter((row) => {
      const winEdge = Math.max(
        row.normal - adventurer.normal,
        row.hard - adventurer.hard,
        row.hell - adventurer.hell,
      );
      const floorEdge = row.avgFloor - adventurer.avgFloor;
      const goldEdge = adventurer.avgGold > 0 ? row.avgGold / adventurer.avgGold - 1 : 0;
      return winEdge < 0.03 && floorEdge < 0.3 && goldEdge < 0.03;
    })
    .map((row) => CLASSES[row.classId].name);

  const combatMisses = relics
    .filter((row) => COMBAT_ECONOMY_RELICS.includes(row.relicId))
    .filter((row) => row.delta < 2 || row.delta > 10)
    .map(
      (row) => `${RELICS[row.relicId].name} ${row.delta >= 0 ? '+' : ''}${row.delta.toFixed(1)}pp`,
    );
  const cursed = relics.find((row) => row.relicId === 'cursedIdol')!;
  const cursedOk = cursed.delta >= -15 && cursed.delta <= 0;
  const gemOk = gemRuns >= 25 && gemRuns <= 40;

  const rows: [string, boolean, string][] = [
    [
      'Classes within ±12pp of Adventurer on Hard/Hell',
      classRangeMisses.length === 0,
      classRangeMisses.length === 0 ? 'within range' : classRangeMisses.join('; '),
    ],
    [
      'Every class is at least 3 points better somewhere',
      classImpactMisses.length === 0,
      classImpactMisses.length === 0 ? 'all classes have an edge' : classImpactMisses.join('; '),
    ],
    [
      'Combat/economy relics gain +2..+10pp on Hard',
      combatMisses.length === 0,
      combatMisses.length === 0 ? 'within range' : combatMisses.join('; '),
    ],
    [
      'Cursed Idol loses 0..-15pp on Hard',
      cursedOk,
      `${cursed.delta >= 0 ? '+' : ''}${cursed.delta.toFixed(1)}pp · ${cursed.gems.toFixed(1)} gems/run`,
    ],
    ['Estimated 25–40 typical runs to unlock everything', gemOk, `${gemRuns} runs`],
  ];

  console.log('\nMeta guardrails (INFO)');
  for (const [label, pass, detail] of rows) {
    console.log(`  INFO  ${pass ? 'met' : 'miss'}  ${label}: ${detail}`);
  }
  console.log(
    `  INFO  exempt  Information relics: ${INFORMATION_RELICS.map((id) => {
      const row = relics.find((entry) => entry.relicId === id)!;
      return `${RELICS[id].name} ${row.delta >= 0 ? '+' : ''}${row.delta.toFixed(1)}pp`;
    }).join(', ')}`,
  );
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
const results = DIFFICULTY_ORDER.map((difficulty) => runMode(difficulty, loadout()));
printSummaryTable(results);
printBossTable(results);
printEarlyDeathRates(results);
targetVerdicts(results);
printGemTable(results);
const classes = printClassTable();
const bestClass = bestClassFor(classes);
const unlocked = DIFFICULTY_ORDER.map((difficulty) =>
  runMode(difficulty, loadout(bestClass, [], [...ALL_RELICS])),
);
printUnlockedComparison(results, unlocked, bestClass);
const relics = printRelicTable();
const normal = results.find((result) => result.difficulty === 'normal')!;
const gemRuns = Math.ceil(netUnlockCost() / averageGems(normal.blind));
metaVerdicts(classes, relics, gemRuns);
console.log(`\nCompleted in ${((Date.now() - started) / 1000).toFixed(1)}s`);
