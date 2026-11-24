import {
  ITEM_RULES,
  LEVEL_UP_MAX_HP,
  SHOP,
  XP_PER_LEVEL,
  levelUpHeal,
  scaledShopPrice,
} from '../config';
import { potionHealFor, scrollCapFor, shieldCapFor, shopPotionPriceFor } from './loadout';
import type {
  ClassId,
  Difficulty,
  GameState,
  Player,
  RelicId,
  RunStats,
  ShopOfferId,
  Tile,
} from './types';

/** XP required to go from `level` to `level + 1` (§2.7). */
export function xpForNextLevel(level: number): number {
  return XP_PER_LEVEL * level;
}

export interface DamageResult {
  /** Shield points consumed by the blow. */
  absorbed: number;
  /** Damage left over for HP after the shield. */
  damage: number;
}

/** Damage hits the shield first, then HP; shield points are consumed (§2.3). */
export function resolveDamage(power: number, shield: number): DamageResult {
  const absorbed = Math.min(Math.max(0, shield), Math.max(0, power));
  return { absorbed, damage: Math.max(0, power - absorbed) };
}

export interface XpResult {
  player: Player;
  /** Levels reached, in order (empty when the player did not level up). */
  levels: number[];
}

/**
 * Adds XP, carrying the remainder over and levelling up as often as the total
 * allows. Each level grants +2 max HP and heals the difficulty's level-up heal.
 */
export function grantXp(
  player: Player,
  amount: number,
  difficulty: Difficulty,
  options: { xpMultiplier?: number; levelUpHealBonus?: number } = {},
): XpResult {
  const gained = Math.max(0, Math.round(amount * (options.xpMultiplier ?? 1)));
  let xp = player.xp + gained;
  let level = player.level;
  let maxHp = player.maxHp;
  const levels: number[] = [];
  const heal = levelUpHeal(difficulty) + (options.levelUpHealBonus ?? 0);

  while (xp >= xpForNextLevel(level)) {
    xp -= xpForNextLevel(level);
    level += 1;
    maxHp += LEVEL_UP_MAX_HP;
    levels.push(level);
  }

  return {
    player: {
      ...player,
      xp,
      level,
      maxHp,
      hp: levels.length > 0 ? Math.min(maxHp, player.hp + levels.length * heal) : player.hp,
    },
    levels,
  };
}

/** Every non-monster tile is revealed, so descending earns the clear bonus (§2.6). */
export function isFloorCleared(tiles: readonly Tile[]): boolean {
  return tiles.every((tile) => tile.content.kind === 'monster' || tile.revealed);
}

export interface ShopOffer {
  id: ShopOfferId;
  name: string;
  description: string;
  price: number;
}

/** The between-floor shop, in display order (§2.8). Prices are base prices. */
export const SHOP_OFFERS: readonly ShopOffer[] = [
  {
    id: 'potion',
    name: 'Potion',
    description: `Heal ${SHOP.potionHeal} HP now`,
    price: SHOP.potionPrice,
  },
  {
    id: 'scroll',
    name: 'Scroll of Sight',
    description: '+1 scroll',
    price: SHOP.scrollPrice,
  },
  {
    id: 'shield',
    name: 'Shield',
    description: `+${SHOP.shieldAmount} shield (max ${ITEM_RULES.shieldMax})`,
    price: SHOP.shieldPrice,
  },
  {
    id: 'maxHp',
    name: 'Max HP',
    description: `+${SHOP.maxHpAmount} max HP, heal ${SHOP.maxHpHeal}`,
    price: SHOP.maxHpPrice,
  },
];

/**
 * Shop offers with the selected difficulty's price multiplier applied. Each
 * Max HP purchase already made this run adds a flat step to the next price.
 */
export function shopOffersFor(
  difficulty: Difficulty,
  maxHpBought = 0,
  classId: ClassId = 'adventurer',
  relics: readonly RelicId[] = [],
): ShopOffer[] {
  const potionHeal = potionHealFor(classId, relics);
  return SHOP_OFFERS.map((offer) => {
    const price =
      offer.id === 'potion'
        ? shopPotionPriceFor(difficulty, classId, relics)
        : scaledShopPrice(offer.price, difficulty) +
          (offer.id === 'maxHp' ? maxHpBought * SHOP.maxHpPriceStep : 0);
    return {
      ...offer,
      description: offer.id === 'potion' ? `Heal ${potionHeal} HP now` : offer.description,
      price,
    };
  });
}

export function shopOffer(
  id: ShopOfferId,
  difficulty: Difficulty,
  maxHpBought = 0,
  classId: ClassId = 'adventurer',
  relics: readonly RelicId[] = [],
): ShopOffer | undefined {
  return shopOffersFor(difficulty, maxHpBought, classId, relics).find((offer) => offer.id === id);
}

/** Hard mode: the revealed, living Dragon burns 1 HP from every other reveal. */
export function dragonIsAwake(state: GameState): boolean {
  if (state.difficulty !== 'hard') return false;
  return state.tiles.some(
    (tile) =>
      tile.revealed &&
      tile.content.kind === 'monster' &&
      tile.content.monster === 'dragon' &&
      tile.content.alive,
  );
}

/** Why an offer cannot be bought right now, or null when it can. */
export type ShopBlockReason = 'bought' | 'gold' | 'full-hp' | 'shield-full' | 'scroll-cap';

export function shopOfferBlockReason(state: GameState, offer: ShopOffer): ShopBlockReason | null {
  if (state.shopBought.includes(offer.id)) return 'bought';
  if (state.player.gold < offer.price) return 'gold';
  if (offer.id === 'potion' && state.player.hp >= state.player.maxHp) return 'full-hp';
  if (offer.id === 'shield' && state.player.shield >= shieldCapFor(state.classId)) {
    return 'shield-full';
  }
  if (
    offer.id === 'scroll' &&
    state.player.scrolls >= scrollCapFor(state.difficulty, state.relics)
  ) {
    return 'scroll-cap';
  }
  return null;
}

/** This floor's share of the run stats, for the floor summary screen. */
export function floorGains(state: GameState): RunStats {
  return {
    monstersSlain: state.stats.monstersSlain - state.floorStartStats.monstersSlain,
    goldEarned: state.stats.goldEarned - state.floorStartStats.goldEarned,
    goldPiles: state.stats.goldPiles - state.floorStartStats.goldPiles,
    goldSpent: state.stats.goldSpent - state.floorStartStats.goldSpent,
    tilesRevealed: state.stats.tilesRevealed - state.floorStartStats.tilesRevealed,
    floorsCleared: state.stats.floorsCleared - state.floorStartStats.floorsCleared,
    floorsWithoutFight: state.stats.floorsWithoutFight - state.floorStartStats.floorsWithoutFight,
    maxGoldHeld: state.stats.maxGoldHeld,
    bossesSlain: state.stats.bossesSlain - state.floorStartStats.bossesSlain,
  };
}
