import { describe, expect, it } from 'vitest';
import {
  FINAL_FLOOR,
  FLOORS,
  bossHpFor,
  getFloorConfig,
  getFloorConfigForDifficulty,
  monsterPower,
} from '../src/config';
import { getNeighbours } from '../src/game/board';
import { generateFloor } from '../src/game/generate';
import type { Difficulty, MonsterId, Tile } from '../src/game/types';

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
      expect(generateFloor(123456, floor, start, 'easy')).toEqual(
        generateFloor(123456, floor, start, 'easy'),
      );
    }
  });

  it('produces a different board for a different seed', () => {
    const a = generateFloor(1, 1, 20, 'easy');
    const b = generateFloor(2, 1, 20, 'easy');
    expect(a.tiles).not.toEqual(b.tiles);
  });

  it('keeps the start tile empty and its neighbourhood monster-free', () => {
    for (const runSeed of [1, 42, 2024, 987654321]) {
      for (const start of [0, 5, 24, 47]) {
        const { width, height, tiles } = generateFloor(runSeed, 1, start, 'easy');
        expect(tiles[start]!.content.kind).toBe('empty');
        expect(tiles[start]!.adjacentPower).toBe(0);

        for (const neighbour of getNeighbours(start, width, height)) {
          expect(tiles[neighbour]!.content.kind).not.toBe('monster');
        }
      }
    }
  });

  it('places the exact content counts from the floor table', () => {
    FLOORS.forEach((_, index) => {
      const floor = index + 1;
      const profile = getFloorConfigForDifficulty('easy', floor);
      const start = Math.floor((profile.cols * profile.rows) / 2);
      const { width, height, tiles } = generateFloor(777, floor, start, 'easy');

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
    const { width, height, tiles } = generateFloor(4321, 3, 25, 'easy');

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
      const { width, height, tiles } = generateFloor(1000 + floor, floor, 20, 'easy');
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
      const { tiles } = generateFloor(555, floor, 20, 'easy');
      expect(countMonster(tiles, 'dragon')).toBe(0);
      expect(countKind(tiles, 'stairs')).toBe(1);
    }

    const finalFloor = generateFloor(555, 10, 20, 'easy');
    expect(countMonster(finalFloor.tiles, 'dragon')).toBe(1);
    expect(countKind(finalFloor.tiles, 'stairs')).toBe(0);
    expect(countItem(finalFloor.tiles, 'chest')).toBe(0);
  });

  it('never puts loot on the start tile, keeps gold at 1-3 and everything uncollected', () => {
    const { tiles } = generateFloor(2468, 1, 15, 'easy');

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
    const { tiles } = generateFloor(13, 2, 30, 'easy');
    for (const tile of tiles) {
      if (tile.content.kind === 'monster') expect(tile.content.alive).toBe(true);
    }
  });

  it('rejects an out-of-range start tile or an unknown floor', () => {
    expect(() => generateFloor(1, 1, -1)).toThrow();
    expect(() => generateFloor(1, 1, 48)).toThrow();
    expect(() => generateFloor(1, 11, 0)).toThrow();
  });

  it('applies the difficulty monster counts and Dragon power while generating', () => {
    const difficulties: Difficulty[] = ['easy', 'normal', 'hard', 'hell'];
    for (const difficulty of difficulties) {
      for (const floor of [1, 2, 3, 4, 10]) {
        const profile = getFloorConfigForDifficulty(difficulty, floor);
        const start = Math.floor((profile.cols * profile.rows) / 2);
        const { tiles } = generateFloor(999, floor, start, difficulty);

        for (const entry of profile.monsters) {
          expect(countMonster(tiles, entry.id)).toBe(entry.count);
        }

        if (floor === 10) {
          if (difficulty === 'hell') {
            expect(countMonster(tiles, 'dragon')).toBe(0);
            expect(countMonster(tiles, 'hydraBody')).toBe(1);
            expect(countMonster(tiles, 'hydraHead')).toBe(4);
            const body = tiles.find(
              (tile) => tile.content.kind === 'monster' && tile.content.monster === 'hydraBody',
            );
            if (body?.content.kind === 'monster') {
              expect(body.content.power).toBe(monsterPower('hydraBody', difficulty));
              expect(body.content.bossMaxHp).toBe(bossHpFor('hydraBody', difficulty));
            }
          } else {
            expect(countMonster(tiles, 'dragon')).toBe(1);
            const dragon = tiles.find(
              (tile) => tile.content.kind === 'monster' && tile.content.monster === 'dragon',
            );
            expect(dragon?.content.kind).toBe('monster');
            if (dragon?.content.kind === 'monster') {
              expect(dragon.content.power).toBe(monsterPower('dragon', difficulty));
              expect(dragon.content.bossMaxHp).toBe(bossHpFor('dragon', difficulty));
            }
          }
        }
      }
    }
  });

  it('leaves final-floor gold tiles empty because no shop remains', () => {
    for (const difficulty of ['easy', 'normal', 'hard', 'hell'] as Difficulty[]) {
      const profile = getFloorConfigForDifficulty(difficulty, FINAL_FLOOR);
      expect(profile.items.gold).toBe(0);

      const start = Math.floor((profile.cols * profile.rows) / 2);
      const { tiles } = generateFloor(2468, FINAL_FLOOR, start, difficulty);
      expect(countItem(tiles, 'gold')).toBe(0);
    }
  });

  it('uses each difficulty potion and scroll counts on the generated board', () => {
    for (const difficulty of ['easy', 'normal', 'hard', 'hell'] as Difficulty[]) {
      const profile = getFloorConfigForDifficulty(difficulty, 10);
      const start = Math.floor((profile.cols * profile.rows) / 2);
      const { tiles } = generateFloor(2468, 10, start, difficulty);

      expect(countItem(tiles, 'potion')).toBe(profile.items.potion);
      expect(countItem(tiles, 'scroll')).toBe(profile.items.scroll);
    }

    expect(getFloorConfigForDifficulty('hard', 10).items.potion).toBe(1);
    expect(getFloorConfigForDifficulty('hell', 1).items.potion).toBe(1);
    expect(getFloorConfigForDifficulty('hell', 10).items.scroll).toBe(0);
  });
});
