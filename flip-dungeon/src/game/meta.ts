import { ACHIEVEMENTS, ACHIEVEMENT_ORDER, CLASSES, GEMS, RELICS, RELIC_ORDER } from '../config';
import { mulberry32 } from './rng';
import { hasRelic } from './loadout';
import { isFloorCleared } from './progression';
import type {
  AchievementId,
  GameState,
  GemBreakdown,
  MetaState,
  RelicId,
  RunSummary,
} from './types';

/** Cleared floors include the final floor if the player won and uncovered it. */
export function clearedFloorCount(state: GameState): number {
  const finalClear = state.status === 'won' && isFloorCleared(state.tiles) ? 1 : 0;
  return state.stats.floorsCleared + finalClear;
}

/**
 * Gem formula: floors completed + fully cleared floors + boss, scaled by the
 * difficulty multiplier and the Cursed Idol, rounded down with a floor of 1.
 */
export function gemBreakdown(state: GameState): GemBreakdown {
  const floorsCompleted = Math.max(0, state.floor - 1);
  const floorsCleared = clearedFloorCount(state);
  const boss = state.stats.bossesSlain > 0 ? GEMS.bossDefeat : 0;
  const base = floorsCompleted + floorsCleared + boss;
  const difficultyMultiplier = GEMS.multipliers[state.difficulty];
  const cursedMultiplier = hasRelic(state.relics, 'cursedIdol')
    ? (RELICS.cursedIdol.gemMultiplier ?? 1)
    : 1;
  const total = Math.max(GEMS.minimum, Math.floor(base * difficultyMultiplier * cursedMultiplier));

  return {
    floorsCompleted,
    floorsCleared,
    boss,
    base,
    difficultyMultiplier,
    cursedMultiplier,
    total,
    achievementGems: 0,
    grandTotal: total,
  };
}

function achievementMet(id: AchievementId, state: GameState, meta: MetaState): boolean {
  const won = state.status === 'won';
  switch (id) {
    case 'firstSteps':
      return state.floor >= 3;
    case 'dragonSlayer':
      return won && state.difficulty === 'normal';
    case 'intoTheFire':
      return won && state.difficulty === 'hard';
    case 'hydraHunter':
      return won && state.difficulty === 'hell';
    case 'thrifty':
      return won && state.maxHpBought === 0;
    case 'cleanSweep':
      return clearedFloorCount(state) >= 3;
    case 'lightTouch':
      return state.stats.floorsWithoutFight >= 1;
    case 'untouchable':
      return state.stats.bossesSlain > 0 && !state.bossFightLow;
    case 'deepPockets':
      return state.stats.maxGoldHeld >= 100;
    case 'curator':
      return meta.unlockedRelics.length >= 5;
  }
}

/** New one-time achievements this run has earned, in display order. */
export function newAchievementsForRun(state: GameState, meta: MetaState): AchievementId[] {
  const earned = new Set(meta.achievements);
  return ACHIEVEMENT_ORDER.filter((id) => !earned.has(id) && achievementMet(id, state, meta));
}

/** Can the player afford any still-locked relic or class with this balance? */
export function hasAffordableUnlock(meta: MetaState, balance = meta.gems): boolean {
  const relicLocked = RELIC_ORDER.some(
    (id) => !meta.unlockedRelics.includes(id) && RELICS[id].cost > 0 && RELICS[id].cost <= balance,
  );
  if (relicLocked) return true;
  return (Object.keys(CLASSES) as (keyof typeof CLASSES)[]).some(
    (id) =>
      !meta.unlockedClasses.includes(id) && CLASSES[id].cost > 0 && CLASSES[id].cost <= balance,
  );
}

export function buildRunSummary(
  state: GameState,
  meta: MetaState,
  achievements: readonly AchievementId[],
): RunSummary {
  const gems = gemBreakdown(state);
  const achievementGems = achievements.reduce((sum, id) => sum + ACHIEVEMENTS[id].reward, 0);
  const grandTotal = gems.total + achievementGems;
  return {
    gems: { ...gems, achievementGems, grandTotal },
    achievements: [...achievements],
    newUnlockAffordable: hasAffordableUnlock(meta, meta.gems + grandTotal),
  };
}

/** Deterministic 1-of-3 offers from the unlocked, not-yet-owned pool. */
export function relicOffersFor(
  runSeed: number,
  floor: number,
  pool: readonly RelicId[],
  owned: readonly RelicId[],
  count: number,
): RelicId[] {
  const available = [...new Set(pool)].filter((id) => !owned.includes(id));
  if (available.length === 0) return [];

  const rng = mulberry32((runSeed ^ Math.imul(floor + 1, 0x9e3779b1)) >>> 0);
  for (let index = available.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(rng() * (index + 1));
    [available[index], available[swap]] = [available[swap]!, available[index]!];
  }
  return available.slice(0, Math.max(0, count));
}
