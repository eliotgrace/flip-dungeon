import { LEVEL_UP_MAX_HP, XP_PER_LEVEL } from '../config';
import type { Player, Tile } from './types';

/** XP required to go from `level` to `level + 1` (§2.7). */
export function xpForNextLevel(level: number): number {
  return XP_PER_LEVEL * level;
}

/** Damage taken from a monster after armor, never negative (§2.3). */
export function calculateDamage(power: number, armor: number): number {
  return Math.max(0, power - armor);
}

export interface XpResult {
  player: Player;
  /** Levels reached, in order (empty when the player did not level up). */
  levels: number[];
}

/**
 * Adds XP, carrying the remainder over and levelling up as often as the total
 * allows. Each level grants +2 max HP and a full heal (§2.7).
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
      hp: levels.length > 0 ? maxHp : player.hp,
    },
    levels,
  };
}

/** Every non-monster tile is revealed, so descending earns the clear bonus (§2.6). */
export function isFloorCleared(tiles: readonly Tile[]): boolean {
  return tiles.every((tile) => tile.content.kind === 'monster' || tile.revealed);
}
