import {
  CLEAR_BONUS_GOLD,
  FINAL_FLOOR,
  ITEM_RULES,
  SAVE_VERSION,
  SCROLL_RADIUS,
  SHOP,
  getFloorConfigForDifficulty,
  hasShopAfter,
  hasShopLater,
  scaleGold,
  scrollCarryCap,
  startingPlayer,
} from '../config';
import { blankTiles, cascadeReveal, cloneTiles, getArea } from './board';
import { generateFloor } from './generate';
import {
  grantXp,
  isFloorCleared,
  resolveDamage,
  shopOffer,
  shopOfferBlockReason,
} from './progression';
import type {
  Difficulty,
  GameEvent,
  GameState,
  Player,
  RunStats,
  ShopOfferId,
  Status,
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

function isPlayable(status: Status): boolean {
  return status === 'playing' || status === 'awaitingFirstTap';
}

function isInside(state: GameState, index: number): boolean {
  return Number.isInteger(index) && index >= 0 && index < state.tiles.length;
}

/** A fresh floor. Tiles are blank placeholders until the first tap generates the board. */
export function createFloorState(
  runSeed: number,
  floor: number,
  player: Player,
  stats: RunStats,
  difficulty: Difficulty,
): GameState {
  const config = getFloorConfigForDifficulty(difficulty, floor);

  return {
    version: SAVE_VERSION,
    difficulty,
    runSeed,
    floor,
    width: config.cols,
    height: config.rows,
    tiles: blankTiles(config.cols * config.rows),
    player: { ...player },
    status: 'awaitingFirstTap',
    stats: { ...stats },
    floorStartStats: { ...stats },
    shopBought: [],
    resultRecorded: false,
  };
}

export function createRun(
  runSeed: number,
  floor = 1,
  difficulty: Difficulty = 'normal',
): GameState {
  return createFloorState(
    runSeed,
    floor,
    startingPlayer(difficulty),
    {
      monstersSlain: 0,
      goldEarned: 0,
      goldSpent: 0,
      tilesRevealed: 0,
    },
    difficulty,
  );
}

/** Generates the floor around the first tap, preserving flags placed before it. */
function generateInto(state: GameState, startIndex: number): GameState {
  const generated = generateFloor(state.runSeed, state.floor, startIndex, state.difficulty);
  const tiles = generated.tiles.map((tile, tileIndex) => {
    const mark = state.tiles[tileIndex]?.mark ?? null;
    return mark === null ? tile : { ...tile, mark };
  });

  return {
    ...state,
    width: generated.width,
    height: generated.height,
    tiles,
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
    if (target.content.kind === 'monster' && target.content.alive) return fight(working, index, []);
    if (target.content.kind === 'item' && !target.content.collected) return collect(working, index);
    return noop(working);
  }

  const tiles = cloneTiles(working.tiles);
  const tile = tiles[index]!;
  tile.revealed = true;

  const revealedIndices = [index];
  if (tile.content.kind === 'empty' && tile.adjacentPower === 0) {
    revealedIndices.push(...cascadeReveal(tiles, working.width, working.height, index));
  }

  const nextState: GameState = {
    ...working,
    tiles,
    stats: {
      ...working.stats,
      tilesRevealed: working.stats.tilesRevealed + revealedIndices.length,
    },
  };

  const revealedEvent: GameEvent = { type: 'revealed', indices: revealedIndices };
  if (tile.content.kind === 'monster') return fight(nextState, index, [revealedEvent]);

  return { state: nextState, events: [revealedEvent] };
}

/**
 * Resolves combat on a revealed, living monster. Damage is applied first; a
 * killing blow ends the run (the monster still counts as slain) before XP and
 * level-ups are awarded.
 */
function fight(state: GameState, index: number, prefix: GameEvent[]): ActionResult {
  const tiles = cloneTiles(state.tiles);
  const tile = tiles[index]!;
  if (tile.content.kind !== 'monster' || !tile.content.alive) {
    return { state, events: prefix };
  }

  const monster = tile.content;
  const { absorbed, damage } = resolveDamage(monster.power, state.player.shield);
  tile.content = { ...monster, alive: false };

  const shield = state.player.shield - absorbed;
  const hp = Math.max(0, state.player.hp - damage);
  const stats: RunStats = { ...state.stats, monstersSlain: state.stats.monstersSlain + 1 };
  const events: GameEvent[] = [
    ...prefix,
    { type: 'fought', index, monster: monster.monster, damage, absorbed, xp: monster.power },
  ];

  if (hp <= 0) {
    events.push({ type: 'died' });
    return {
      state: {
        ...state,
        tiles,
        player: { ...state.player, hp: 0, shield },
        stats,
        status: 'dead',
        causeOfDeath: monster.monster,
      },
      events,
    };
  }

  const xpResult = grantXp({ ...state.player, hp, shield }, monster.power, state.difficulty);
  for (const level of xpResult.levels) events.push({ type: 'levelUp', level });

  // The final floor's Dragon leaves the victory chest behind (§2.9).
  if (monster.monster === 'dragon') {
    tile.content = { kind: 'item', item: 'chest', collected: false };
    events.push({ type: 'chestAppeared', index });
  }

  return {
    state: { ...state, tiles, player: xpResult.player, stats },
    events,
  };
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
    case 'gold':
      amount = item.amount ?? 0;
      player.gold += amount;
      stats.goldEarned += amount;
      break;
    case 'potion':
      player.hp = Math.min(player.maxHp, player.hp + ITEM_RULES.potionHeal);
      break;
    case 'shield':
      if (player.shield >= ITEM_RULES.shieldMax) {
        amount = scaleGold(ITEM_RULES.shieldOverflowGold, state.difficulty);
        player.gold += amount;
        stats.goldEarned += amount;
      } else {
        player.shield = Math.min(ITEM_RULES.shieldMax, player.shield + ITEM_RULES.shieldPerItem);
      }
      break;
    case 'scroll':
      if (player.scrolls >= scrollCarryCap(state.difficulty)) {
        // A scroll at the cap is only worth picking up if gold still has a use.
        if (!hasShopLater(state.difficulty, state.floor)) return noop(state);
        amount = 2;
        player.gold += amount;
        stats.goldEarned += amount;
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

  return {
    state: {
      ...state,
      tiles,
      player: { ...state.player, scrolls: state.player.scrolls - 1 },
      stats: { ...state.stats, tilesRevealed: state.stats.tilesRevealed + revealed.size },
    },
    events: [
      { type: 'scrollUsed', index },
      { type: 'revealed', indices: [...revealed] },
    ],
  };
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
  const bonus =
    cleared && hasShopLater(state.difficulty, state.floor)
      ? scaleGold(CLEAR_BONUS_GOLD, state.difficulty)
      : 0;
  const player: Player = { ...state.player, gold: state.player.gold + bonus };
  const stats: RunStats = { ...state.stats, goldEarned: state.stats.goldEarned + bonus };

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
    },
    events,
  };
}

/** Leaves the between-floor shop and starts the next floor (§2.6). */
export function leaveShop(state: GameState): ActionResult {
  if (state.status !== 'shop' || state.floor >= FINAL_FLOOR) return noop(state);

  const next = createFloorState(
    state.runSeed,
    state.floor + 1,
    state.player,
    state.stats,
    state.difficulty,
  );
  return { state: next, events: [{ type: 'descended', floor: next.floor }] };
}

/** Buys one shop offer; each offer can be bought once per shop visit (§2.8). */
export function buy(state: GameState, offerId: ShopOfferId): ActionResult {
  if (state.status !== 'shop') return noop(state);
  if (!hasShopAfter(state.difficulty, state.floor)) return noop(state);

  const offer = shopOffer(offerId, state.difficulty);
  if (!offer || shopOfferBlockReason(state, offer) !== null) {
    return noop(state);
  }

  const player = { ...state.player, gold: state.player.gold - offer.price };

  switch (offerId) {
    case 'potion':
      player.hp = Math.min(player.maxHp, player.hp + SHOP.potionHeal);
      break;
    case 'scroll':
      player.scrolls += 1;
      break;
    case 'shield':
      player.shield = Math.min(ITEM_RULES.shieldMax, player.shield + SHOP.shieldAmount);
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
