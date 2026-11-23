import {
  DEV_FLOOR_START,
  DIFFICULTY_ORDER,
  FINAL_FLOOR,
  ITEM_RULES,
  LEVEL_UP_MAX_HP,
  scaleGold,
  scrollCarryCap,
  startingPlayer,
} from './config';
import { createFloorState, createRun } from './game/actions';
import type { Difficulty, GameState, Player } from './game/types';

/**
 * Dev-only shortcuts, read from the URL in dev (`?seed=123&floor=5`) and
 * stripped from production builds by the `import.meta.env.DEV` guard in main.
 */
export interface DevStartOptions {
  seed?: number;
  floor?: number;
  difficulty?: Difficulty;
  unlockAll?: boolean;
}

function isDifficulty(value: string): value is Difficulty {
  return (DIFFICULTY_ORDER as readonly string[]).includes(value);
}

export function readDevOptions(search: string): DevStartOptions | null {
  const params = new URLSearchParams(search);
  const options: DevStartOptions = {};

  const rawSeed = params.get('seed');
  if (rawSeed !== null && /^\d+$/.test(rawSeed)) {
    const seed = Number(rawSeed);
    if (Number.isSafeInteger(seed)) options.seed = seed >>> 0;
  }

  const rawFloor = params.get('floor');
  if (rawFloor !== null && /^\d+$/.test(rawFloor)) {
    const floor = Number(rawFloor);
    if (floor >= 1 && floor <= FINAL_FLOOR) options.floor = floor;
  }

  const rawDifficulty = params.get('difficulty');
  if (rawDifficulty !== null && isDifficulty(rawDifficulty)) {
    options.difficulty = rawDifficulty;
  }

  if (params.get('unlockAll') === '1') options.unlockAll = true;

  return Object.keys(options).length === 0 ? null : options;
}

/** Rough stats for a player who has already cleared the floors below `floor`. */
export function devPlayerForFloor(floor: number, difficulty: Difficulty = 'normal'): Player {
  const start = startingPlayer(difficulty);
  const levels = Math.floor((floor - 1) / DEV_FLOOR_START.levelEvery);
  const maxHp = start.maxHp + levels * LEVEL_UP_MAX_HP;

  return {
    hp: maxHp,
    maxHp,
    shield: Math.min(
      ITEM_RULES.shieldMax,
      Math.floor((floor - 1) / DEV_FLOOR_START.shieldEvery) * ITEM_RULES.shieldPerItem,
    ),
    level: start.level + levels,
    xp: 0,
    gold: scaleGold((floor - 1) * DEV_FLOOR_START.goldPerFloor, difficulty),
    scrolls: Math.min(
      scrollCarryCap(difficulty),
      start.scrolls + Math.floor((floor - 1) / DEV_FLOOR_START.scrollEvery),
    ),
  };
}

/** Starts a run from the dev options (falling back to a random seed). */
export function createDevRun(
  options: DevStartOptions,
  fallbackSeed: number,
  fallbackDifficulty: Difficulty = 'normal',
): GameState {
  const seed = options.seed ?? fallbackSeed;
  const floor = options.floor ?? 1;
  const difficulty = options.difficulty ?? fallbackDifficulty;

  if (floor === 1) return createRun(seed, 1, difficulty);

  return createFloorState(
    seed,
    floor,
    devPlayerForFloor(floor, difficulty),
    {
      monstersSlain: 0,
      goldEarned: 0,
      goldSpent: 0,
      tilesRevealed: 0,
    },
    difficulty,
  );
}
