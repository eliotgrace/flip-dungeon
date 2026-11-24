import { describe, expect, it } from 'vitest';
import {
  DIFFICULTY_ORDER,
  FINAL_FLOOR,
  HYDRA_HEAD_COUNT,
  getFloorConfig,
  getFloorConfigForDifficulty,
  hasShopAfter,
  hasShopLater,
  levelUpHeal,
  monsterPower,
  nextDifficulty,
  scaleGold,
  scaledShopPrice,
  scrollCarryCap,
  startingPlayer,
} from '../src/config';
import type { Difficulty } from '../src/game/types';

const MODES: Difficulty[] = ['easy', 'normal', 'hard', 'hell'];

function totalMonsters(difficulty: Difficulty, floor: number): number {
  return getFloorConfigForDifficulty(difficulty, floor).monsters.reduce(
    (sum, entry) => sum + entry.count,
    0,
  );
}

describe('difficulty preset table', () => {
  it('matches the tuned starting HP, level-up heal, scroll cap and Dragon power', () => {
    expect(MODES.map((mode) => startingPlayer(mode).hp)).toEqual([10, 10, 8, 8]);
    expect(MODES.map((mode) => startingPlayer(mode).maxHp)).toEqual([10, 10, 8, 8]);
    expect(MODES.map(levelUpHeal)).toEqual([4, 4, 4, 2]);
    expect(MODES.map((mode) => scrollCarryCap(mode))).toEqual([3, 3, 2, 1]);
    expect(MODES.map((mode) => monsterPower('dragon', mode))).toEqual([12, 6, 3, 25]);
    expect(MODES.map((mode) => getFloorConfigForDifficulty(mode, 10).monsters.length)).toEqual([
      5, 5, 5, 6,
    ]);
  });

  it('uses the gold and shop price multipliers', () => {
    expect(MODES.map((mode) => scaleGold(5, mode))).toEqual([5, 4, 2, 3]);
    expect(MODES.map((mode) => scaleGold(2, mode))).toEqual([2, 2, 1, 1]);
    expect([3, 5, 8, 10].map((price) => scaledShopPrice(price, 'easy'))).toEqual([3, 5, 8, 10]);
    expect([3, 5, 8, 10].map((price) => scaledShopPrice(price, 'normal'))).toEqual([4, 6, 10, 13]);
    expect([3, 5, 8, 10].map((price) => scaledShopPrice(price, 'hard'))).toEqual([4, 7, 11, 14]);
  });

  it('schedules shops per difficulty and never after the final floor', () => {
    for (let floor = 1; floor < FINAL_FLOOR; floor += 1) {
      expect(hasShopAfter('easy', floor)).toBe(true);
      expect(hasShopAfter('normal', floor)).toBe(true);
    }
    for (let floor = 1; floor <= FINAL_FLOOR; floor += 1) {
      expect(hasShopAfter('hard', floor)).toBe([3, 6, 9].includes(floor));
      expect(hasShopAfter('hell', floor)).toBe([5, 8, 9].includes(floor));
    }
    expect(hasShopAfter('easy', FINAL_FLOOR)).toBe(false);
  });

  it('treats gold as useless after the last shop of the run', () => {
    for (const mode of MODES) {
      expect(hasShopLater(mode, FINAL_FLOOR)).toBe(false);
      expect(getFloorConfigForDifficulty(mode, FINAL_FLOOR).items.gold).toBe(0);
      expect(hasShopLater(mode, FINAL_FLOOR - 1)).toBe(true);
      expect(getFloorConfigForDifficulty(mode, FINAL_FLOOR - 1).items.gold).toBeGreaterThan(0);
    }
  });

  it('chains unlocks in order', () => {
    expect(DIFFICULTY_ORDER).toEqual(['easy', 'normal', 'hard', 'hell']);
    expect(nextDifficulty('easy')).toBe('normal');
    expect(nextDifficulty('normal')).toBe('hard');
    expect(nextDifficulty('hard')).toBe('hell');
    expect(nextDifficulty('hell')).toBeNull();
  });
});

describe('difficulty floor modifiers', () => {
  it('only Normal adds one weakest monster, and only on floors 1-3', () => {
    const base1 = getFloorConfig(1);
    const normal1 = getFloorConfigForDifficulty('normal', 1);
    expect(normal1.monsters[0]!.id).toBe('rat');
    expect(normal1.monsters[0]!.count).toBe(base1.monsters[0]!.count + 1);

    expect(totalMonsters('normal', 1)).toBe(totalMonsters('easy', 1) + 1);
    expect(totalMonsters('normal', 3)).toBe(totalMonsters('easy', 3) + 1);
    expect(totalMonsters('normal', 4)).toBe(totalMonsters('easy', 4));
  });

  it('spreads the Hard +15% and Hell +25% extra monsters across the types', () => {
    const hard1 = totalMonsters('hard', 1);
    const hell1 = totalMonsters('hell', 1);
    const hard10 = totalMonsters('hard', 10);
    const hell10 = totalMonsters('hell', 10);

    expect(hard1).toBe(Math.round(totalMonsters('easy', 1) * 1.15));
    expect(hell1).toBe(Math.round(totalMonsters('easy', 1) * 1.25));
    expect(hard10).toBe(Math.round(totalMonsters('easy', 10) * 1.15));
    // Hell replaces one Dragon with one body + four heads.
    expect(hell10).toBe(Math.round(totalMonsters('easy', 10) * 1.25) + HYDRA_HEAD_COUNT);

    const types = getFloorConfigForDifficulty('hell', 10).monsters;
    expect(types.filter((entry) => entry.count > 0).length).toBeGreaterThan(1);
    expect(types.find((entry) => entry.id === 'dragon')).toBeUndefined();
    expect(types.find((entry) => entry.id === 'hydraBody')?.count).toBe(1);
    expect(types.find((entry) => entry.id === 'hydraHead')?.count).toBe(HYDRA_HEAD_COUNT);
  });

  it('reduces potions and board scrolls only on the harder modes', () => {
    expect(getFloorConfigForDifficulty('easy', 1).items.potion).toBe(1);
    expect(getFloorConfigForDifficulty('normal', 1).items.potion).toBe(1);
    expect(getFloorConfigForDifficulty('hard', 1).items.potion).toBe(0);
    expect(getFloorConfigForDifficulty('hell', 1).items.potion).toBe(1);

    expect(getFloorConfigForDifficulty('hard', 10).items.potion).toBe(1);
    expect(getFloorConfigForDifficulty('hell', 10).items.potion).toBe(3);
    expect(getFloorConfigForDifficulty('hell', 3).items.scroll).toBe(0);
    expect(getFloorConfigForDifficulty('hard', 3).items.scroll).toBe(
      getFloorConfig(3).items.scroll,
    );
  });
});
