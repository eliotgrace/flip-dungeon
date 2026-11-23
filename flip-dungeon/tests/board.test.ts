import { describe, expect, it } from 'vitest';
import { getFloorConfig } from '../src/config';
import {
  cascadeReveal,
  cloneTiles,
  computeAdjacentPower,
  currentMonsterPower,
  getNeighbours,
  hydraHeadsAlive,
  makeTile,
  monsterLegend,
  remainingPower,
} from '../src/game/board';
import { generateFloor } from '../src/game/generate';
import type { MonsterId, Tile, TileContent } from '../src/game/types';

function tile(content: TileContent = { kind: 'empty' }, adjacentPower = 0): Tile {
  return { content, revealed: false, mark: null, adjacentPower };
}

describe('getNeighbours', () => {
  it('finds 8 neighbours in the middle of a board', () => {
    expect(new Set(getNeighbours(4, 3, 3))).toEqual(new Set([0, 1, 2, 3, 5, 6, 7, 8]));
  });

  it('handles corners and edges', () => {
    expect(getNeighbours(0, 3, 3)).toEqual([1, 3, 4]);
    expect(getNeighbours(1, 3, 3)).toEqual([0, 2, 3, 4, 5]);
    expect(new Set(getNeighbours(8, 3, 3))).toEqual(new Set([4, 5, 7]));
    expect(new Set(getNeighbours(2, 3, 2))).toEqual(new Set([1, 4, 5]));
  });
});

describe('computeAdjacentPower', () => {
  it('sums the power of the monsters in all 8 surrounding tiles', () => {
    const tiles = Array.from({ length: 9 }, () => tile());
    tiles[0] = tile({ kind: 'monster', monster: 'rat', power: 1, alive: true });
    tiles[8] = tile({ kind: 'monster', monster: 'skeleton', power: 3, alive: true });

    computeAdjacentPower(tiles, 3, 3);

    expect(tiles[4]!.adjacentPower).toBe(4); // rat + skeleton
    expect(tiles[1]!.adjacentPower).toBe(1); // rat
    expect(tiles[3]!.adjacentPower).toBe(1); // rat
    expect(tiles[5]!.adjacentPower).toBe(3); // skeleton
    expect(tiles[7]!.adjacentPower).toBe(3); // skeleton
    expect(tiles[0]!.adjacentPower).toBe(0); // monsters do not count themselves
    expect(tiles[2]!.adjacentPower).toBe(0);
  });

  it('works on rectangular boards', () => {
    const tiles = Array.from({ length: 6 }, () => tile());
    tiles[3] = tile({ kind: 'monster', monster: 'bat', power: 2, alive: true });

    computeAdjacentPower(tiles, 3, 2);

    expect(tiles[0]!.adjacentPower).toBe(2);
    expect(tiles[1]!.adjacentPower).toBe(2);
    expect(tiles[2]!.adjacentPower).toBe(0);
    expect(tiles[3]!.adjacentPower).toBe(0);
    expect(tiles[4]!.adjacentPower).toBe(2);
    expect(tiles[5]!.adjacentPower).toBe(0);
  });
});

describe('cascadeReveal', () => {
  /**
   * 0 = revealed zero tile (start), 1 = numbered empty, 2..5 = other,
   * m = monster (power 1), x = marked, i = item
   */
  function makeBoard(): Tile[] {
    const tiles = Array.from({ length: 9 }, () => tile());
    tiles[0] = { ...tiles[0]!, revealed: true };
    tiles[1] = tile({ kind: 'empty' }, 1);
    tiles[2] = tile({ kind: 'empty' }, 1);
    tiles[4] = tile({ kind: 'monster', monster: 'rat', power: 1, alive: true });
    tiles[5] = tile({ kind: 'item', item: 'potion', collected: false });
    tiles[6] = { ...tile(), mark: 'unknown' };
    return tiles;
  }

  it('reveals the connected zero-power region and stops at numbers', () => {
    const tiles = makeBoard();
    const revealed = cascadeReveal(tiles, 3, 3, 0);

    expect(new Set(revealed)).toEqual(new Set([1, 3, 5, 7, 8]));
    expect(revealed).toHaveLength(new Set(revealed).size);
    expect(tiles[2]!.revealed).toBe(false); // behind a numbered tile
  });

  it('never reveals monsters or marked tiles', () => {
    const tiles = makeBoard();
    cascadeReveal(tiles, 3, 3, 0);

    expect(tiles[4]!.revealed).toBe(false); // monster
    expect(tiles[6]!.revealed).toBe(false); // marked
  });

  it('reveals items and stairs along the way but never monsters', () => {
    // 4x2: 0 start, 1 numbered, 2/5/6 zero, 3 item, 4 stairs, 7 monster.
    const tiles = Array.from({ length: 8 }, () => tile());
    tiles[0] = { ...tiles[0]!, revealed: true };
    tiles[1] = tile({ kind: 'empty' }, 2);
    tiles[3] = tile({ kind: 'item', item: 'gold', amount: 2, collected: false });
    tiles[4] = tile({ kind: 'stairs' });
    tiles[7] = tile({ kind: 'monster', monster: 'rat', power: 1, alive: true });

    const revealed = cascadeReveal(tiles, 4, 2, 0);

    expect(new Set(revealed)).toEqual(new Set([1, 2, 3, 4, 5, 6]));
    expect(tiles[3]!.revealed).toBe(true);
    expect(tiles[4]!.revealed).toBe(true);
    expect(tiles[7]!.revealed).toBe(false);
  });

  it('does nothing from a numbered tile', () => {
    const tiles = makeBoard();
    tiles[1] = { ...tiles[1]!, revealed: true };

    expect(cascadeReveal(tiles, 3, 3, 1)).toEqual([]);
    expect(tiles.filter((entry) => entry.revealed)).toHaveLength(2); // 0 and 1
  });
});

describe('cloneTiles', () => {
  it('copies tiles and their content without sharing references', () => {
    const tiles = [tile({ kind: 'item', item: 'gold', amount: 2, collected: false })];
    const copy = cloneTiles(tiles);

    copy[0]!.content = { kind: 'empty' };

    expect(tiles[0]!.content.kind).toBe('item');
    expect(copy[0]!.content.kind).toBe('empty');
  });
});

describe('makeTile', () => {
  it('defaults to a hidden empty tile with zero power', () => {
    expect(makeTile()).toEqual({
      content: { kind: 'empty' },
      revealed: false,
      mark: null,
      adjacentPower: 0,
    });
  });
});

describe('remainingPower', () => {
  it('returns the adjacent power when nothing is revealed or marked', () => {
    const tiles = Array.from({ length: 9 }, () => tile());
    tiles[4] = tile({ kind: 'empty' }, 12);
    expect(remainingPower(tiles, 4, 3, 3)).toBe(12);
  });

  it('subtracts adjacent revealed monsters, alive or defeated', () => {
    const tiles = Array.from({ length: 9 }, () => tile());
    tiles[4] = tile({ kind: 'empty' }, 10);
    tiles[0] = {
      ...tile({ kind: 'monster', monster: 'goblin', power: 4, alive: true }),
      revealed: true,
    };
    tiles[8] = {
      ...tile({ kind: 'monster', monster: 'ghost', power: 5, alive: false }),
      revealed: true,
    };

    expect(remainingPower(tiles, 4, 3, 3)).toBe(1);
  });

  it('subtracts monster marks but not unknown marks', () => {
    const tiles = Array.from({ length: 9 }, () => tile());
    tiles[4] = tile({ kind: 'empty' }, 10);
    tiles[2] = { ...tile(), mark: 'bat' };
    tiles[6] = { ...tile(), mark: 'ghost' };
    tiles[0] = { ...tile(), mark: 'unknown' };

    expect(remainingPower(tiles, 4, 3, 3)).toBe(3);
  });

  it('dims at zero and goes negative for a wrong mark', () => {
    const zero = Array.from({ length: 9 }, () => tile());
    zero[4] = tile({ kind: 'empty' }, 4);
    zero[0] = {
      ...tile({ kind: 'monster', monster: 'goblin', power: 4, alive: true }),
      revealed: true,
    };
    expect(remainingPower(zero, 4, 3, 3)).toBe(0);

    const negative = Array.from({ length: 9 }, () => tile());
    negative[4] = tile({ kind: 'empty' }, 3);
    negative[2] = { ...tile(), mark: 'ghost' };
    expect(remainingPower(negative, 4, 3, 3)).toBe(-2);
  });

  it('uses the difficulty Dragon power for a dragon mark', () => {
    const tiles = Array.from({ length: 9 }, () => tile());
    tiles[4] = tile({ kind: 'empty' }, 25);
    tiles[0] = { ...tile(), mark: 'dragon' };

    expect(remainingPower(tiles, 4, 3, 3, 'normal')).toBe(19);
    expect(remainingPower(tiles, 4, 3, 3, 'hell')).toBe(0);
  });
});

describe('monsterLegend', () => {
  const monsterTile = (monster: MonsterId, power: number, alive = true): Tile =>
    tile({ kind: 'monster', monster, power, alive });

  it('returns nothing when the floor has no monsters', () => {
    expect(monsterLegend([])).toEqual([]);
    expect(
      monsterLegend([
        tile(),
        tile({ kind: 'item', item: 'gold', amount: 2, collected: false }),
        tile({ kind: 'stairs' }),
      ]),
    ).toEqual([]);
  });

  it('counts the remaining monsters separately from the total', () => {
    const tiles = [
      monsterTile('rat', 1),
      monsterTile('rat', 1, false),
      monsterTile('rat', 1),
      monsterTile('bat', 2),
      tile(),
    ];

    expect(monsterLegend(tiles)).toEqual([
      { monster: 'rat', power: 1, total: 3, remaining: 2, marked: 0 },
      { monster: 'bat', power: 2, total: 1, remaining: 1, marked: 0 },
    ]);
  });

  it('keeps fully defeated types listed with zero remaining', () => {
    const tiles = [monsterTile('goblin', 4, false), monsterTile('rat', 1)];

    expect(monsterLegend(tiles)).toEqual([
      { monster: 'rat', power: 1, total: 1, remaining: 1, marked: 0 },
      { monster: 'goblin', power: 4, total: 1, remaining: 0, marked: 0 },
    ]);
  });

  it('sorts weakest first regardless of tile order', () => {
    const tiles = [
      monsterTile('ogre', 6),
      monsterTile('ghost', 5),
      monsterTile('rat', 1),
      monsterTile('skeleton', 3),
    ];

    expect(monsterLegend(tiles).map((entry) => entry.monster)).toEqual([
      'rat',
      'skeleton',
      'ghost',
      'ogre',
    ]);
  });

  it('counts monster marks per type and ignores unknown marks', () => {
    const tiles = [
      monsterTile('rat', 1),
      monsterTile('bat', 2),
      { ...tile(), mark: 'rat' as const },
      { ...tile(), mark: 'rat' as const },
      { ...tile(), mark: 'bat' as const },
      { ...tile(), mark: 'unknown' as const },
    ];

    expect(monsterLegend(tiles)).toEqual([
      { monster: 'rat', power: 1, total: 1, remaining: 1, marked: 2 },
      { monster: 'bat', power: 2, total: 1, remaining: 1, marked: 1 },
    ]);
  });

  it('uses the enraged Hydra head power and counts heads for the body guard', () => {
    const tiles = [
      monsterTile('hydraHead', 0),
      monsterTile('hydraHead', 0),
      monsterTile('hydraHead', 0, false),
      monsterTile('hydraBody', 2),
    ];

    expect(hydraHeadsAlive(tiles)).toBe(2);
    expect(currentMonsterPower(tiles, 'hydraHead', 'hell')).toBe(1);
    expect(monsterLegend(tiles).find((entry) => entry.monster === 'hydraHead')).toMatchObject({
      power: 1,
      total: 3,
      remaining: 2,
    });
  });

  it('uses the current enraged head power for head marks in the assist', () => {
    const tiles = Array.from({ length: 9 }, () => tile());
    tiles[4] = tile({ kind: 'empty' }, 10);
    tiles[0] = monsterTile('hydraHead', 4);
    tiles[1] = { ...tile(), mark: 'hydraHead' as const };

    expect(remainingPower(tiles, 4, 3, 3, 'hell')).toBe(6);
  });

  it('reports every placed monster as undefeated on a freshly generated floor', () => {
    const profile = getFloorConfig(1);
    const { tiles } = generateFloor(2024, 1, 20, 'easy');
    const legend = monsterLegend(tiles);

    expect(new Set(legend.map((entry) => entry.monster))).toEqual(
      new Set(profile.monsters.map((monster) => monster.id)),
    );
    for (const entry of legend) {
      const configured = profile.monsters.find((monster) => monster.id === entry.monster);
      expect(entry.total).toBe(configured?.count);
      expect(entry.remaining).toBe(entry.total);
    }
  });
});
