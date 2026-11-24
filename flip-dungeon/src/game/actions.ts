import {
  CLASSES,
  CLEAR_BONUS_GOLD,
  FINAL_FLOOR,
  FREE_RELICS,
  ITEM_RULES,
  RELIC_CHOICE_FLOORS,
  RELICS,
  RELIC_OFFER_COUNT,
  SAVE_VERSION,
  SCROLL_RADIUS,
  SHOP,
  getFloorConfigForDifficulty,
  hasShopAfter,
  hasShopLater,
  scaleGold,
  startingPlayer,
} from '../config';
import {
  blankTiles,
  cascadeReveal,
  cloneTiles,
  currentMonsterPower,
  getArea,
  hydraHeadsAlive,
} from './board';
import { generateFloor } from './generate';
import {
  applyRelicNow,
  applyStartingRelics,
  bossDamageFor,
  floorStartShield,
  hasRelic,
  potionHealFor,
  scrollCapFor,
  shieldCapFor,
  xpGainFor,
} from './loadout';
import { relicOffersFor } from './meta';
import {
  dragonIsAwake,
  grantXp,
  isFloorCleared,
  resolveDamage,
  shopOffer,
  shopOfferBlockReason,
} from './progression';
import { mulberry32 } from './rng';
import type {
  ClassId,
  Difficulty,
  GameEvent,
  GameState,
  Player,
  RelicId,
  RunStats,
  ShopOfferId,
  Status,
  Tile,
  TileMark,
} from './types';

export interface ActionResult {
  state: GameState;
  events: GameEvent[];
}

const NO_EVENTS: GameEvent[] = [];

function noop(state: GameState): ActionResult {
  return { state, events: NO_EVENTS };
}

function addGold(player: Player, stats: RunStats, amount: number): void {
  player.gold += amount;
  stats.goldEarned += amount;
  stats.maxGoldHeld = Math.max(stats.maxGoldHeld, player.gold);
}

function isPlayable(status: Status): boolean {
  return status === 'playing' || status === 'awaitingFirstTap';
}

function isInside(state: GameState, index: number): boolean {
  return Number.isInteger(index) && index >= 0 && index < state.tiles.length;
}

export interface RunLoadout {
  classId: ClassId;
  relics: RelicId[];
  relicPool: RelicId[];
}

export interface CreateRunOptions {
  classId?: ClassId;
  relics?: RelicId[];
  relicPool?: RelicId[];
}

const DEFAULT_LOADOUT: RunLoadout = {
  classId: 'adventurer',
  relics: [],
  relicPool: [...FREE_RELICS],
};

function emptyStats(startGold = 0): RunStats {
  return {
    monstersSlain: 0,
    goldEarned: 0,
    goldPiles: 0,
    goldSpent: 0,
    tilesRevealed: 0,
    floorsCleared: 0,
    floorsWithoutFight: 0,
    maxGoldHeld: startGold,
    bossesSlain: 0,
  };
}

/** A fresh floor. Tiles are blank placeholders until the first tap generates the board. */
export function createFloorState(
  runSeed: number,
  floor: number,
  player: Player,
  stats: RunStats,
  difficulty: Difficulty,
  maxHpBought = 0,
  loadout: RunLoadout = DEFAULT_LOADOUT,
): GameState {
  const config = getFloorConfigForDifficulty(difficulty, floor);
  const floorPlayer = { ...player };
  const gainedShield = floorStartShield(floorPlayer, loadout.relics, floor, loadout.classId);
  if (gainedShield > 0) {
    floorPlayer.shield = Math.min(shieldCapFor(loadout.classId), floorPlayer.shield + gainedShield);
  }

  return {
    version: SAVE_VERSION,
    difficulty,
    runSeed,
    floor,
    width: config.cols,
    height: config.rows,
    tiles: blankTiles(config.cols * config.rows),
    player: floorPlayer,
    status: 'awaitingFirstTap',
    stats: { ...stats },
    floorStartStats: { ...stats },
    shopBought: [],
    maxHpBought,
    classId: loadout.classId,
    relics: [...loadout.relics],
    relicPool: [...loadout.relicPool],
    relicChoice: null,
    bossFightLow: false,
    resultRecorded: false,
  };
}

export function createRun(
  runSeed: number,
  floor = 1,
  difficulty: Difficulty = 'normal',
  options: CreateRunOptions = {},
): GameState {
  const classId = options.classId ?? 'adventurer';
  const relics = [...(options.relics ?? [])];
  const relicPool = [...(options.relicPool ?? FREE_RELICS)];
  const player = applyStartingRelics(startingPlayer(difficulty, classId), relics, difficulty);

  return createFloorState(runSeed, floor, player, emptyStats(player.gold), difficulty, 0, {
    classId,
    relics,
    relicPool,
  });
}

/** Generates the floor around the first tap, preserving flags placed before it. */
function generateInto(state: GameState, startIndex: number): GameState {
  const generated = generateFloor(
    state.runSeed,
    state.floor,
    startIndex,
    state.difficulty,
    state.classId,
    state.relics,
  );
  const tiles = generated.tiles.map((tile, tileIndex) => {
    const mark = state.tiles[tileIndex]?.mark ?? null;
    return mark === null ? tile : { ...tile, mark };
  });

  let bonusRevealed = 0;
  if (hasRelic(state.relics, 'treasureMap')) {
    const stairs = tiles.find((tile) => tile.content.kind === 'stairs');
    if (stairs && !stairs.revealed) {
      stairs.revealed = true;
      stairs.mark = null;
      bonusRevealed += 1;
    }
  }
  if (hasRelic(state.relics, 'seersMonocle')) {
    const monsters = tiles
      .map((tile, index) => ({ tile, index }))
      .filter(({ tile }) => tile.content.kind === 'monster' && !tile.revealed);
    if (monsters.length > 0) {
      const rng = mulberry32((state.runSeed ^ Math.imul(state.floor + 1, 0x85ebca6b)) >>> 0);
      const pick = monsters[Math.floor(rng() * monsters.length)]!;
      pick.tile.revealed = true;
      pick.tile.mark = null;
      bonusRevealed += 1;
    }
  }

  return {
    ...state,
    width: generated.width,
    height: generated.height,
    tiles,
    stats: {
      ...state.stats,
      tilesRevealed: state.stats.tilesRevealed + bonusRevealed,
    },
    status: 'playing',
  };
}

/**
 * One tile tap. Hidden tiles are revealed (with cascades); revealed items are
 * collected; revealed live monsters are fought. Tapping revealed stairs does
 * nothing here — the UI asks whether to descend.
 */
export function reveal(state: GameState, index: number): ActionResult {
  if (!isPlayable(state.status) || !isInside(state, index)) return noop(state);

  let working = state;

  if (working.status === 'awaitingFirstTap') {
    if (working.tiles[index]!.mark !== null) return noop(state);
    working = generateInto(working, index);
  }

  const target = working.tiles[index]!;
  if (target.mark !== null) return noop(state);

  if (target.revealed) {
    if (target.content.kind === 'monster' && target.content.alive) {
      if (target.content.monster === 'hydraBody' && hydraHeadsAlive(working.tiles) > 0) {
        return noop(working);
      }
      return fight(working, index, []);
    }
    if (target.content.kind === 'item' && !target.content.collected) return collect(working, index);
    return noop(working);
  }

  const awake = dragonIsAwake(working);
  const tiles = cloneTiles(working.tiles);
  const tile = tiles[index]!;
  tile.revealed = true;

  const revealedIndices = [index];
  if (tile.content.kind === 'empty' && tile.adjacentPower === 0) {
    revealedIndices.push(...cascadeReveal(tiles, working.width, working.height, index));
  }

  let nextState: GameState = {
    ...working,
    tiles,
    stats: {
      ...working.stats,
      tilesRevealed: working.stats.tilesRevealed + revealedIndices.length,
    },
  };
  const events: GameEvent[] = [{ type: 'revealed', indices: revealedIndices }];

  if (awake && working.difficulty === 'hard') {
    const awakeResult = applyAwakeDamage(nextState, revealedIndices.length);
    nextState = awakeResult.state;
    events.push(...awakeResult.events);
    if (nextState.status === 'dead') return { state: nextState, events };
  }

  if (tile.content.kind === 'monster') {
    // Multi-turn bosses are revealed first; the next tap starts an exchange.
    if (
      tile.content.monster === 'hydraBody' ||
      (tile.content.monster === 'dragon' && tile.content.bossMaxHp !== undefined)
    ) {
      return {
        state: {
          ...nextState,
          bossFightLow: nextState.bossFightLow || nextState.player.hp < nextState.player.maxHp / 2,
        },
        events,
      };
    }
    return fight(nextState, index, events);
  }

  return { state: nextState, events };
}

function applyAwakeDamage(
  state: GameState,
  tilesRevealed: number,
): { state: GameState; events: GameEvent[] } {
  const { absorbed, damage } = resolveDamage(tilesRevealed, state.player.shield);
  const shield = Math.max(0, state.player.shield - absorbed);
  const hp = Math.max(0, state.player.hp - damage);
  const events: GameEvent[] = [{ type: 'awakeDamage', amount: tilesRevealed, absorbed, damage }];
  const bossFightLow = state.bossFightLow || hp < state.player.maxHp / 2;

  if (hp <= 0) {
    events.push({ type: 'died' });
    return {
      state: {
        ...state,
        player: { ...state.player, hp: 0, shield },
        bossFightLow,
        status: 'dead',
        causeOfDeath: 'dragon',
      },
      events,
    };
  }

  return {
    state: { ...state, player: { ...state.player, hp, shield }, bossFightLow },
    events,
  };
}

/**
 * Resolves combat on a revealed, living monster. Damage is applied first; a
 * killing blow ends the run (the monster still counts as slain) before XP and
 * level-ups are awarded. Multi-turn bosses use `bossExchange` instead.
 */
function fight(state: GameState, index: number, prefix: GameEvent[]): ActionResult {
  const tiles = cloneTiles(state.tiles);
  const tile = tiles[index]!;
  if (tile.content.kind !== 'monster' || !tile.content.alive) {
    return { state, events: prefix };
  }

  const monster = tile.content;
  if (monster.bossHp !== undefined && monster.bossMaxHp !== undefined) {
    return bossExchange(state, tiles, index, prefix);
  }

  const isBoss = monster.monster === 'dragon' || monster.monster === 'hydraBody';
  // Hydra heads grow after each sibling dies, so use the current live power.
  const attackPower =
    monster.monster === 'hydraHead'
      ? currentMonsterPower(state.tiles, 'hydraHead', state.difficulty)
      : monster.power;
  const { absorbed, damage } = resolveDamage(attackPower, state.player.shield);
  tile.content = { ...monster, alive: false };

  const shield = state.player.shield - absorbed;
  const hp = Math.max(0, state.player.hp - damage);
  const gainedXp = xpGainFor(monster.power, state.classId, state.relics);
  const stats: RunStats = {
    ...state.stats,
    monstersSlain: state.stats.monstersSlain + 1,
    bossesSlain: state.stats.bossesSlain + (isBoss ? 1 : 0),
  };
  const bossFightLow = state.bossFightLow || (isBoss && hp < state.player.maxHp / 2);
  const events: GameEvent[] = [
    ...prefix,
    { type: 'fought', index, monster: monster.monster, damage, absorbed, xp: gainedXp },
  ];

  if (monster.monster === 'hydraHead') {
    const remaining = tiles.filter(
      (other) =>
        other.content.kind === 'monster' &&
        other.content.monster === 'hydraHead' &&
        other.content.alive,
    );
    const deadHeads = tiles.filter(
      (other) =>
        other.content.kind === 'monster' &&
        other.content.monster === 'hydraHead' &&
        !other.content.alive,
    ).length;
    if (remaining.length > 0) {
      events.push({
        type: 'hydraEnraged',
        power: monster.power + deadHeads,
        headsRemaining: remaining.length,
      });
    } else {
      events.push({ type: 'hydraHeadsCleared' });
    }
  }

  if (hp <= 0) {
    events.push({ type: 'died' });
    return {
      state: {
        ...state,
        tiles,
        player: { ...state.player, hp: 0, shield },
        stats,
        bossFightLow,
        status: 'dead',
        causeOfDeath: monster.monster,
      },
      events,
    };
  }

  const healEvery = RELICS.vampireFang.healOnKillEvery ?? 1;
  const healOnKill =
    hasRelic(state.relics, 'vampireFang') && stats.monstersSlain % healEvery === 0
      ? (RELICS.vampireFang.healOnKill ?? 0)
      : 0;
  const healedHp = healOnKill > 0 ? Math.min(state.player.maxHp, hp + healOnKill) : hp;
  const xpResult = grantXp({ ...state.player, hp: healedHp, shield }, gainedXp, state.difficulty, {
    levelUpHealBonus: CLASSES[state.classId].levelUpHealBonus ?? 0,
  });
  for (const level of xpResult.levels) events.push({ type: 'levelUp', level });

  // The final floor's boss leaves the victory chest behind (§2.9).
  if (isBoss) {
    tile.content = { kind: 'item', item: 'chest', collected: false };
    events.push({ type: 'chestAppeared', index });
  }

  return {
    state: { ...state, tiles, player: xpResult.player, stats, bossFightLow },
    events,
  };
}

/**
 * One exchange against a multi-turn boss: the player deals damage equal to
 * their level, then the boss hits back unless the blow kills it.
 */
function bossExchange(
  state: GameState,
  tiles: Tile[],
  index: number,
  prefix: GameEvent[],
): ActionResult {
  const tile = tiles[index]!;
  if (tile.content.kind !== 'monster') return { state, events: prefix };

  const monster = tile.content;
  const bossMaxHp = monster.bossMaxHp ?? 0;
  const bossDamage = bossDamageFor(state);
  const bossHp = Math.max(0, (monster.bossHp ?? bossMaxHp) - bossDamage);
  const killed = bossHp <= 0;
  const player: Player = { ...state.player };
  const events: GameEvent[] = [...prefix];
  const result = resolveDamage(monster.power, player.shield);
  const absorbed = result.absorbed;
  const damage = result.damage;
  player.shield = Math.max(0, player.shield - absorbed);
  player.hp = Math.max(0, player.hp - damage);
  const bossFightLow = state.bossFightLow || player.hp < player.maxHp / 2;
  const gainedXp = killed ? xpGainFor(monster.power, state.classId, state.relics) : 0;

  tile.content = { ...monster, bossHp, alive: !killed };
  events.push({
    type: 'fought',
    index,
    monster: monster.monster,
    damage,
    absorbed,
    xp: gainedXp,
    bossDamage,
    bossHp,
    bossMaxHp,
    killed,
  });

  const stats: RunStats = killed
    ? {
        ...state.stats,
        monstersSlain: state.stats.monstersSlain + 1,
        bossesSlain: state.stats.bossesSlain + 1,
      }
    : state.stats;

  if (player.hp <= 0) {
    events.push({ type: 'died' });
    return {
      state: {
        ...state,
        tiles,
        player: { ...player, hp: 0 },
        stats,
        bossFightLow,
        status: 'dead',
        causeOfDeath: monster.monster,
      },
      events,
    };
  }

  if (killed) {
    const healEvery = RELICS.vampireFang.healOnKillEvery ?? 1;
    const healOnKill =
      hasRelic(state.relics, 'vampireFang') && stats.monstersSlain % healEvery === 0
        ? (RELICS.vampireFang.healOnKill ?? 0)
        : 0;
    if (healOnKill > 0) {
      player.hp = Math.min(player.maxHp, player.hp + healOnKill);
    }
    tile.content = { kind: 'item', item: 'chest', collected: false };
    events.push({ type: 'chestAppeared', index });
    const xpResult = grantXp(player, gainedXp, state.difficulty, {
      levelUpHealBonus: CLASSES[state.classId].levelUpHealBonus ?? 0,
    });
    player.hp = xpResult.player.hp;
    player.maxHp = xpResult.player.maxHp;
    player.xp = xpResult.player.xp;
    player.level = xpResult.player.level;
    for (const level of xpResult.levels) events.push({ type: 'levelUp', level });
  }

  return { state: { ...state, tiles, player, stats, bossFightLow }, events };
}

/** Picks up a revealed item and applies its effect (§2.4). */
export function collect(state: GameState, index: number): ActionResult {
  if (state.status !== 'playing' || !isInside(state, index)) return noop(state);

  const tile = state.tiles[index]!;
  if (!tile.revealed || tile.content.kind !== 'item' || tile.content.collected) {
    return noop(state);
  }

  // A potion at full health is left on the board rather than wasted (§2.4).
  if (tile.content.item === 'potion' && state.player.hp >= state.player.maxHp) {
    return noop(state);
  }

  const item = tile.content;
  const tiles = cloneTiles(state.tiles);
  tiles[index]!.content = { ...item, collected: true };

  const player = { ...state.player };
  const stats = { ...state.stats };
  let amount: number | undefined;
  let status: Status = state.status;

  switch (item.item) {
    case 'gold': {
      stats.goldPiles += 1;
      const every = RELICS.luckyCoin.goldPerPileEvery ?? 1;
      const lucky =
        hasRelic(state.relics, 'luckyCoin') && stats.goldPiles % every === 0
          ? (RELICS.luckyCoin.goldPerPile ?? 0)
          : 0;
      amount = (item.amount ?? 0) + lucky;
      addGold(player, stats, amount);
      break;
    }
    case 'potion':
      player.hp = Math.min(player.maxHp, player.hp + potionHealFor(state.classId, state.relics));
      break;
    case 'shield':
      if (player.shield >= shieldCapFor(state.classId)) {
        amount = scaleGold(ITEM_RULES.shieldOverflowGold, state.difficulty, state.classId);
        addGold(player, stats, amount);
      } else {
        player.shield = Math.min(
          shieldCapFor(state.classId),
          player.shield + ITEM_RULES.shieldPerItem,
        );
      }
      break;
    case 'scroll':
      if (player.scrolls >= scrollCapFor(state.difficulty, state.relics)) {
        // A scroll at the cap is only worth picking up if gold still has a use.
        if (!hasShopLater(state.difficulty, state.floor)) return noop(state);
        amount = 2;
        addGold(player, stats, amount);
      } else {
        player.scrolls += 1;
      }
      break;
    case 'heart':
      player.maxHp += ITEM_RULES.heartMaxHp;
      player.hp = Math.min(player.maxHp, player.hp + ITEM_RULES.heartHeal);
      break;
    case 'chest':
      status = 'won';
      break;
  }

  const events: GameEvent[] = [
    {
      type: 'collected',
      index,
      item: item.item,
      ...(amount === undefined ? {} : { amount }),
    },
  ];
  if (status === 'won') events.push({ type: 'won' });

  return { state: { ...state, tiles, player, stats, status }, events };
}

/**
 * Spends one Scroll of Sight to reveal the 3x3 area around `index` safely:
 * monsters are revealed but stay alive, flags are cleared, and cascades still
 * run from any zero-power empty tiles (§2.5).
 */
export function useScroll(state: GameState, index: number): ActionResult {
  if (state.status !== 'playing' || !isInside(state, index) || state.player.scrolls <= 0) {
    return noop(state);
  }

  const tiles = cloneTiles(state.tiles);
  const revealed = new Set<number>();
  const area = getArea(index, state.width, state.height, SCROLL_RADIUS);

  // A scroll aimed at an area with nothing hidden is not wasted (§2.5).
  if (area.every((tileIndex) => state.tiles[tileIndex]!.revealed)) {
    return noop(state);
  }

  for (const tileIndex of area) {
    const tile = tiles[tileIndex]!;
    if (!tile.revealed) {
      tile.revealed = true;
      revealed.add(tileIndex);
    }
    tile.mark = null;
  }

  for (const tileIndex of area) {
    const tile = tiles[tileIndex]!;
    if (tile.content.kind !== 'empty' || tile.adjacentPower !== 0) continue;
    for (const extra of cascadeReveal(tiles, state.width, state.height, tileIndex)) {
      revealed.add(extra);
    }
  }

  let nextState: GameState = {
    ...state,
    tiles,
    player: { ...state.player, scrolls: state.player.scrolls - 1 },
    stats: { ...state.stats, tilesRevealed: state.stats.tilesRevealed + revealed.size },
  };
  const events: GameEvent[] = [
    { type: 'scrollUsed', index },
    { type: 'revealed', indices: [...revealed] },
  ];

  if (dragonIsAwake(state) && state.difficulty === 'hard') {
    const awakeResult = applyAwakeDamage(nextState, revealed.size);
    nextState = awakeResult.state;
    events.push(...awakeResult.events);
  }

  return { state: nextState, events };
}

/**
 * Finishes the current floor when the stairs have been revealed (§2.6).
 * Awards the clear bonus if every non-monster tile was revealed and opens the
 * between-floor shop; the next floor starts in `leaveShop`.
 */
export function descend(state: GameState): ActionResult {
  if (state.status !== 'playing') return noop(state);

  const stairsRevealed = state.tiles.some(
    (tile) => tile.revealed && tile.content.kind === 'stairs',
  );
  if (!stairsRevealed || state.floor >= FINAL_FLOOR) return noop(state);

  const cleared = isFloorCleared(state.tiles);
  const noFight = state.stats.monstersSlain === state.floorStartStats.monstersSlain;
  const bonus =
    cleared && hasShopLater(state.difficulty, state.floor) && !hasRelic(state.relics, 'treasureMap')
      ? scaleGold(CLEAR_BONUS_GOLD, state.difficulty, state.classId)
      : 0;
  const player: Player = { ...state.player, gold: state.player.gold + bonus };
  const stats: RunStats = {
    ...state.stats,
    goldEarned: state.stats.goldEarned + bonus,
    floorsCleared: state.stats.floorsCleared + (cleared ? 1 : 0),
    floorsWithoutFight: state.stats.floorsWithoutFight + (noFight ? 1 : 0),
    maxGoldHeld: Math.max(state.stats.maxGoldHeld, player.gold),
  };

  const offers = RELIC_CHOICE_FLOORS.includes(state.floor)
    ? relicOffersFor(state.runSeed, state.floor, state.relicPool, state.relics, RELIC_OFFER_COUNT)
    : [];
  const relicChoice = offers.length > 0 ? { floor: state.floor, offers } : null;

  const events: GameEvent[] = [];
  if (cleared) events.push({ type: 'floorCleared' });
  events.push({ type: 'shopOpened', floor: state.floor });

  return {
    state: {
      ...state,
      player,
      stats,
      status: 'shop',
      shopBought: [],
      relicChoice,
    },
    events,
  };
}

/** Resolves the floor 3/6 relic offer; `null` skips it. */
export function chooseRelic(state: GameState, relicId: RelicId | null): ActionResult {
  if (state.status !== 'shop' || state.relicChoice === null) return noop(state);
  if (relicId !== null && !state.relicChoice.offers.includes(relicId)) return noop(state);

  if (relicId === null) {
    return {
      state: { ...state, relicChoice: null },
      events: [{ type: 'relicChosen', relic: null }],
    };
  }
  if (state.relics.includes(relicId)) return noop(state);

  const relics = [...state.relics, relicId];
  const player = applyRelicNow(state.player, relicId, state.difficulty, relics);
  return {
    state: { ...state, player, relics, relicChoice: null },
    events: [{ type: 'relicChosen', relic: relicId }],
  };
}

/** Leaves the between-floor shop and starts the next floor (§2.6). */
export function leaveShop(state: GameState): ActionResult {
  if (state.status !== 'shop' || state.floor >= FINAL_FLOOR) return noop(state);
  if (state.relicChoice !== null) return noop(state);

  const next = createFloorState(
    state.runSeed,
    state.floor + 1,
    state.player,
    state.stats,
    state.difficulty,
    state.maxHpBought,
    { classId: state.classId, relics: state.relics, relicPool: state.relicPool },
  );
  return { state: next, events: [{ type: 'descended', floor: next.floor }] };
}

/** Buys one shop offer; each offer can be bought once per shop visit (§2.8). */
export function buy(state: GameState, offerId: ShopOfferId): ActionResult {
  if (state.status !== 'shop') return noop(state);
  if (!hasShopAfter(state.difficulty, state.floor)) return noop(state);

  const offer = shopOffer(
    offerId,
    state.difficulty,
    state.maxHpBought,
    state.classId,
    state.relics,
  );
  if (!offer || shopOfferBlockReason(state, offer) !== null) {
    return noop(state);
  }

  const player = { ...state.player, gold: state.player.gold - offer.price };

  switch (offerId) {
    case 'potion':
      player.hp = Math.min(player.maxHp, player.hp + potionHealFor(state.classId, state.relics));
      break;
    case 'scroll':
      player.scrolls += 1;
      break;
    case 'shield':
      player.shield = Math.min(shieldCapFor(state.classId), player.shield + SHOP.shieldAmount);
      break;
    case 'maxHp':
      player.maxHp += SHOP.maxHpAmount;
      player.hp = Math.min(player.maxHp, player.hp + SHOP.maxHpHeal);
      break;
  }

  return {
    state: {
      ...state,
      player,
      stats: { ...state.stats, goldSpent: state.stats.goldSpent + offer.price },
      shopBought: [...state.shopBought, offerId],
      maxHpBought: state.maxHpBought + (offerId === 'maxHp' ? 1 : 0),
    },
    events: [{ type: 'bought', offer: offerId, price: offer.price }],
  };
}

/** Sets (or clears) a note mark on a hidden tile. Revealed tiles cannot be marked. */
export function setMark(state: GameState, index: number, mark: TileMark | null): ActionResult {
  if (!isPlayable(state.status) || !isInside(state, index)) {
    return noop(state);
  }

  const tile = state.tiles[index]!;
  if (tile.revealed) return noop(state);

  if (mark !== null && mark !== 'unknown') {
    const onFloor = getFloorConfigForDifficulty(state.difficulty, state.floor).monsters.some(
      (entry) => entry.id === mark,
    );
    if (!onFloor) return noop(state);
  }

  if (tile.mark === mark) return { state, events: NO_EVENTS };

  const tiles = cloneTiles(state.tiles);
  tiles[index]!.mark = mark;

  return { state: { ...state, tiles }, events: NO_EVENTS };
}
