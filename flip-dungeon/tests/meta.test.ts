import { describe, expect, it } from 'vitest';
import { RELIC_ORDER } from '../src/config';
import { createRun } from '../src/game/actions';
import {
  buildRunSummary,
  gemBreakdown,
  hasAffordableUnlock,
  newAchievementsForRun,
  relicOffersFor,
} from '../src/game/meta';
import type { GameState, MetaState } from '../src/game/types';

function meta(overrides: Partial<MetaState> = {}): MetaState {
  return {
    version: 1,
    gems: 0,
    unlockedRelics: ['vampireFang', 'luckyCoin', 'ironSkin', 'scholarsQuill'],
    unlockedClasses: ['adventurer'],
    achievements: [],
    selectedClass: 'adventurer',
    runs: 0,
    wins: 0,
    totalGemsEarned: 0,
    ...overrides,
  };
}

function deadRun(overrides: Partial<GameState> = {}): GameState {
  const base = createRun(5, 5, 'hard');
  return {
    ...base,
    status: 'dead',
    stats: {
      ...base.stats,
      floorsCleared: 2,
      floorsWithoutFight: 1,
      maxGoldHeld: 100,
    },
    ...overrides,
  };
}

describe('gem formula', () => {
  it('adds completed floors, cleared floors and the boss, then scales for difficulty', () => {
    const gems = gemBreakdown(deadRun());

    expect(gems.floorsCompleted).toBe(4);
    expect(gems.floorsCleared).toBe(2);
    expect(gems.boss).toBe(0);
    expect(gems.base).toBe(6);
    expect(gems.difficultyMultiplier).toBe(1.5);
    expect(gems.total).toBe(9);
  });

  it('counts the boss and doubles the total with the Cursed Idol', () => {
    const base = createRun(5, 5, 'hard', { relics: ['cursedIdol'] });
    const state = {
      ...base,
      status: 'dead' as const,
      stats: { ...base.stats, floorsCleared: 2, bossesSlain: 1 },
    };

    const gems = gemBreakdown(state);

    expect(gems.base).toBe(11);
    expect(gems.cursedMultiplier).toBe(2);
    expect(gems.total).toBe(33);
  });

  it('never grants less than 1 gem', () => {
    const state = { ...createRun(1, 1, 'easy'), status: 'dead' as const };
    expect(gemBreakdown(state).total).toBe(1);
  });
});

describe('achievements and summary', () => {
  it('evaluates the run achievements and adds their rewards', () => {
    const state: GameState = {
      ...deadRun({ floor: 5 }),
      status: 'won',
      difficulty: 'normal',
      maxHpBought: 0,
      bossFightLow: false,
      stats: {
        ...deadRun().stats,
        floorsCleared: 3,
        floorsWithoutFight: 1,
        bossesSlain: 1,
        maxGoldHeld: 100,
      },
    };
    const current = meta({ unlockedRelics: RELIC_ORDER.slice(0, 5) });

    const earned = newAchievementsForRun(state, current);
    const summary = buildRunSummary(state, current, earned);

    expect(earned).toEqual(
      expect.arrayContaining([
        'firstSteps',
        'dragonSlayer',
        'thrifty',
        'cleanSweep',
        'lightTouch',
        'untouchable',
        'deepPockets',
        'curator',
      ]),
    );
    expect(summary.gems.achievementGems).toBeGreaterThan(0);
    expect(summary.gems.grandTotal).toBe(summary.gems.total + summary.gems.achievementGems);
  });

  it('does not re-award an achievement already in meta', () => {
    const state = { ...deadRun({ floor: 5 }) };
    const current = meta({ achievements: ['firstSteps'] });
    expect(newAchievementsForRun(state, current)).not.toContain('firstSteps');
  });

  it('reports when a locked item is affordable', () => {
    const current = meta({ gems: 20 });
    expect(hasAffordableUnlock(current)).toBe(true);

    const poor = meta({ gems: 1 });
    expect(hasAffordableUnlock(poor)).toBe(false);
  });
});

describe('relic offers', () => {
  it('offers three deterministic, unique, unowned relics from the pool', () => {
    const first = relicOffersFor(123, 3, RELIC_ORDER, ['vampireFang'], 3);
    const second = relicOffersFor(123, 3, RELIC_ORDER, ['vampireFang'], 3);

    expect(first).toEqual(second);
    expect(first).toHaveLength(3);
    expect(new Set(first).size).toBe(3);
    expect(first).not.toContain('vampireFang');
    expect(first.every((id) => RELIC_ORDER.includes(id))).toBe(true);
  });

  it('returns an empty offer list when everything in the pool is owned', () => {
    expect(relicOffersFor(1, 3, ['luckyCoin'], ['luckyCoin'], 3)).toEqual([]);
  });
});
