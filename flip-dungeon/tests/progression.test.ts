import { describe, expect, it } from 'vitest';
import { LEVEL_UP_HEAL, LEVEL_UP_MAX_HP, XP_PER_LEVEL } from '../src/config';
import { grantXp, isFloorCleared, resolveDamage, xpForNextLevel } from '../src/game/progression';
import type { Player, Tile, TileContent } from '../src/game/types';

function player(overrides: Partial<Player> = {}): Player {
  return {
    hp: 10,
    maxHp: 10,
    shield: 0,
    level: 1,
    xp: 0,
    gold: 0,
    scrolls: 1,
    ...overrides,
  };
}

function tile(content: TileContent, revealed = false): Tile {
  return { content, revealed, mark: null, adjacentPower: 0 };
}

describe('xpForNextLevel', () => {
  it('needs 5 x the current level', () => {
    expect(XP_PER_LEVEL).toBe(5);
    expect(xpForNextLevel(1)).toBe(5);
    expect(xpForNextLevel(2)).toBe(10);
    expect(xpForNextLevel(3)).toBe(15);
  });
});

describe('grantXp', () => {
  it('levels up, carries XP over and heals a flat amount', () => {
    const result = grantXp(player({ hp: 3, xp: 4 }), 3, 'normal');

    expect(result.player.level).toBe(2);
    expect(result.player.xp).toBe(2);
    expect(result.player.maxHp).toBe(10 + LEVEL_UP_MAX_HP);
    expect(result.player.hp).toBe(3 + LEVEL_UP_HEAL);
    expect(result.levels).toEqual([2]);
  });

  it('handles several level-ups from one award', () => {
    // Level 1 -> 2 costs 5, level 2 -> 3 costs 10; 17 XP leaves 2 over.
    const result = grantXp(player(), 17, 'normal');

    expect(result.player.level).toBe(3);
    expect(result.player.xp).toBe(2);
    expect(result.player.maxHp).toBe(10 + LEVEL_UP_MAX_HP * 2);
    expect(result.player.hp).toBe(result.player.maxHp);
    expect(result.levels).toEqual([2, 3]);
  });

  it('does not heal without a level-up', () => {
    const result = grantXp(player({ hp: 4, xp: 1 }), 2, 'normal');

    expect(result.player.level).toBe(1);
    expect(result.player.xp).toBe(3);
    expect(result.player.hp).toBe(4);
    expect(result.player.maxHp).toBe(10);
    expect(result.levels).toEqual([]);
  });

  it('levels up exactly on the threshold and heals a flat amount', () => {
    const result = grantXp(player({ hp: 2, xp: 0 }), 5, 'normal');

    expect(result.player.level).toBe(2);
    expect(result.player.xp).toBe(0);
    expect(result.player.hp).toBe(2 + LEVEL_UP_HEAL);
  });

  it('uses the difficulty level-up heal', () => {
    expect(grantXp(player({ hp: 2, xp: 0 }), 5, 'hard').player.hp).toBe(6);
    expect(grantXp(player({ hp: 2, xp: 0 }), 5, 'hell').player.hp).toBe(4);
  });
});

describe('resolveDamage', () => {
  it('spends shield first and sends only the remainder to HP', () => {
    expect(resolveDamage(5, 0)).toEqual({ absorbed: 0, damage: 5 });
    expect(resolveDamage(5, 2)).toEqual({ absorbed: 2, damage: 3 });
    expect(resolveDamage(2, 2)).toEqual({ absorbed: 2, damage: 0 });
    expect(resolveDamage(1, 3)).toEqual({ absorbed: 1, damage: 0 });
    expect(resolveDamage(5, 10)).toEqual({ absorbed: 5, damage: 0 });
  });

  it('never absorbs more than the blow or a negative shield', () => {
    expect(resolveDamage(0, 3)).toEqual({ absorbed: 0, damage: 0 });
    expect(resolveDamage(3, -2)).toEqual({ absorbed: 0, damage: 3 });
  });
});

describe('isFloorCleared', () => {
  it('ignores monsters and requires every other tile to be revealed', () => {
    const rat = tile({ kind: 'monster', monster: 'rat', power: 1, alive: true }, false);
    const gold = tile({ kind: 'item', item: 'gold', amount: 2, collected: false }, true);
    const stairs = tile({ kind: 'stairs' }, true);

    expect(isFloorCleared([rat, gold, stairs, tile({ kind: 'empty' }, true)])).toBe(true);
    expect(isFloorCleared([rat, gold, stairs, tile({ kind: 'empty' }, false)])).toBe(false);
  });

  it('treats defeated monsters as monsters', () => {
    const deadRat = tile({ kind: 'monster', monster: 'rat', power: 1, alive: false }, true);
    expect(isFloorCleared([deadRat])).toBe(true);
  });

  it('never lets hidden monsters block the bonus, marked or not', () => {
    const hiddenRat = tile({ kind: 'monster', monster: 'rat', power: 1, alive: true }, false);
    const markedBat = {
      ...tile({ kind: 'monster', monster: 'bat', power: 2, alive: true }, false),
      mark: 'unknown' as const,
    };
    const markedDeadGoblin = {
      ...tile({ kind: 'monster', monster: 'goblin', power: 4, alive: false }, false),
      mark: 'unknown' as const,
    };

    expect(
      isFloorCleared([hiddenRat, markedBat, markedDeadGoblin, tile({ kind: 'stairs' }, true)]),
    ).toBe(true);
  });
});
