import { ITEM_RULES, LEVEL_UP_HEAL, LEVEL_UP_MAX_HP, SHOP, XP_PER_LEVEL } from '../config';
import type { GameState, Player, RunStats, ShopOfferId, Tile } from './types';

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
 * allows. Each level grants +2 max HP and heals 5 HP (§2.7).
 */
export function grantXp(player: Player, amount: number): XpResult {
  let xp = player.xp + amount;
  let level = player.level;
  let maxHp = player.maxHp;
  const levels: number[] = [];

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
      hp:
        levels.length > 0 ? Math.min(maxHp, player.hp + levels.length * LEVEL_UP_HEAL) : player.hp,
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

/** The between-floor shop, in display order (§2.8). */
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

export function shopOffer(id: ShopOfferId): ShopOffer | undefined {
  return SHOP_OFFERS.find((offer) => offer.id === id);
}

/** Why an offer cannot be bought right now, or null when it can. */
export type ShopBlockReason = 'bought' | 'gold' | 'full-hp' | 'shield-full';

export function shopOfferBlockReason(
  player: Player,
  bought: readonly ShopOfferId[],
  offer: ShopOffer,
): ShopBlockReason | null {
  if (bought.includes(offer.id)) return 'bought';
  if (player.gold < offer.price) return 'gold';
  if (offer.id === 'potion' && player.hp >= player.maxHp) return 'full-hp';
  if (offer.id === 'shield' && player.shield >= ITEM_RULES.shieldMax) return 'shield-full';
  return null;
}

/** This floor's share of the run stats, for the floor summary screen. */
export function floorGains(state: GameState): RunStats {
  return {
    monstersSlain: state.stats.monstersSlain - state.floorStartStats.monstersSlain,
    goldEarned: state.stats.goldEarned - state.floorStartStats.goldEarned,
    goldSpent: state.stats.goldSpent - state.floorStartStats.goldSpent,
    tilesRevealed: state.stats.tilesRevealed - state.floorStartStats.tilesRevealed,
  };
}
