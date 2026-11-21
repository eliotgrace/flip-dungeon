import { LEVEL_UP_HEAL, LEVEL_UP_MAX_HP, XP_PER_LEVEL } from '../config';
import type { Player, Tile } from './types';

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
