import { describe, expect, it } from 'vitest';
import { FLOORS, getFloorConfig } from '../src/config';
import { getNeighbours } from '../src/game/board';
import { generateFloor } from '../src/game/generate';
import type { MonsterId, Tile } from '../src/game/types';

function countKind(tiles: Tile[], kind: Tile['content']['kind']): number {
  return tiles.filter((tile) => tile.content.kind === kind).length;
}

function countMonster(tiles: Tile[], id: MonsterId): number {
  return tiles.filter((tile) => tile.content.kind === 'monster' && tile.content.monster === id)
    .length;
}

function countItem(tiles: Tile[], item: string): number {
  return tiles.filter((tile) => tile.content.kind === 'item' && tile.content.item === item).length;
}

describe('generateFloor', () => {
  it('is deterministic for the same seed, floor and start tile', () => {
    for (const floor of [1, 4, 10]) {
      const profile = getFloorConfig(floor);
      const start = Math.floor((profile.cols * profile.rows) / 2);
      expect(generateFloor(123456, floor, start)).toEqual(generateFloor(123456, floor, start));
    }
  });

  it('produces a different board for a different seed', () => {
    const a = generateFloor(1, 1, 20);
    const b = generateFloor(2, 1, 20);
    expect(a.tiles).not.toEqual(b.tiles);
  });

  it('keeps the start tile empty and its neighbourhood monster-free', () => {
    for (const runSeed of [1, 42, 2024, 987654321]) {
      for (const start of [0, 5, 24, 47]) {
        const { width, height, tiles } = generateFloor(runSeed, 1, start);
        expect(tiles[start]!.content.kind).toBe('empty');
        expect(tiles[start]!.adjacentPower).toBe(0);

        for (const neighbour of getNeighbours(start, width, height)) {
          expect(tiles[neighbour]!.content.kind).not.toBe('monster');
        }
      }
    }
  });

  it('places the exact content counts from the floor table', () => {
    FLOORS.forEach((profile, index) => {
      const floor = index + 1;
      const start = Math.floor((profile.cols * profile.rows) / 2);
      const { width, height, tiles } = generateFloor(777, floor, start);

      expect(tiles).toHaveLength(profile.cols * profile.rows);
      expect(width).toBe(profile.cols);
      expect(height).toBe(profile.rows);

      const monsterTotal = profile.monsters.reduce((sum, entry) => sum + entry.count, 0);
      expect(countKind(tiles, 'monster')).toBe(monsterTotal);
      for (const entry of profile.monsters) {
        expect(countMonster(tiles, entry.id)).toBe(entry.count);
      }

      for (const [item, count] of Object.entries(profile.items)) {
        expect(countItem(tiles, item)).toBe(count);
      }

      expect(countKind(tiles, 'stairs')).toBe(profile.stairs ? 1 : 0);

      const placed =
        countKind(tiles, 'monster') + countKind(tiles, 'item') + countKind(tiles, 'stairs');
      expect(countKind(tiles, 'empty')).toBe(width * height - placed);
      expect(tiles[start]!.content.kind).toBe('empty');
    });
  });

  it('computes adjacent power as the sum of neighbouring monster power', () => {
    const { width, height, tiles } = generateFloor(4321, 3, 25);

    for (let index = 0; index < tiles.length; index += 1) {
      const expected = getNeighbours(index, width, height).reduce((sum, neighbourIndex) => {
        const content = tiles[neighbourIndex]!.content;
        return content.kind === 'monster' ? sum + content.power : sum;
      }, 0);
      expect(tiles[index]!.adjacentPower).toBe(expected);
    }
  });

  it('places the stairs outside the safe zone, never next to the start', () => {
    for (const floor of [1, 2, 3, 4, 5, 6, 7, 8, 9]) {
      const { width, height, tiles } = generateFloor(1000 + floor, floor, 20);
      const stairs = tiles
        .map((tile, index) => ({ tile, index }))
        .filter(({ tile }) => tile.content.kind === 'stairs');
      expect(stairs).toHaveLength(1);

      const stairsIndex = stairs[0]!.index;
      expect(getNeighbours(20, width, height)).not.toContain(stairsIndex);
      expect(stairsIndex).not.toBe(20);
    }
  });

  it('puts the Dragon on floor 10 and nowhere else, with no stairs on floor 10', () => {
    for (const floor of [1, 2, 3, 4, 5, 6, 7, 8, 9]) {
      const { tiles } = generateFloor(555, floor, 20);
      expect(countMonster(tiles, 'dragon')).toBe(0);
      expect(countKind(tiles, 'stairs')).toBe(1);
    }

    const finalFloor = generateFloor(555, 10, 20);
    expect(countMonster(finalFloor.tiles, 'dragon')).toBe(1);
    expect(countKind(finalFloor.tiles, 'stairs')).toBe(0);
    expect(countItem(finalFloor.tiles, 'chest')).toBe(0);
  });

  it('never puts loot on the start tile, keeps gold at 1-3 and everything uncollected', () => {
    const { tiles } = generateFloor(2468, 1, 15);

    for (const tile of tiles) {
      if (tile.content.kind !== 'item') continue;
      expect(tile.content.collected).toBe(false);
      if (tile.content.item === 'gold') {
        expect(tile.content.amount).toBeGreaterThanOrEqual(1);
        expect(tile.content.amount).toBeLessThanOrEqual(3);
      }
    }

    // The start tile is always empty; make sure items sit somewhere else.
    expect(tiles[15]!.content.kind).toBe('empty');
  });

  it('keeps every monster alive at generation', () => {
    const { tiles } = generateFloor(13, 2, 30);
    for (const tile of tiles) {
      if (tile.content.kind === 'monster') expect(tile.content.alive).toBe(true);
    }
  });

  it('rejects an out-of-range start tile or an unknown floor', () => {
    expect(() => generateFloor(1, 1, -1)).toThrow();
    expect(() => generateFloor(1, 1, 48)).toThrow();
    expect(() => generateFloor(1, 11, 0)).toThrow();
  });
});
