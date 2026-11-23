import { DEV_FLOOR_START, FINAL_FLOOR, ITEM_RULES, LEVEL_UP_MAX_HP, PLAYER_START } from './config';
import { createFloorState, createRun } from './game/actions';
import type { GameState, Player } from './game/types';

/**
 * Dev-only shortcuts, read from the URL in dev (`?seed=123&floor=5`) and
 * stripped from production builds by the `import.meta.env.DEV` guard in main.
 */
export interface DevStartOptions {
  seed?: number;
  floor?: number;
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

  return options.seed === undefined && options.floor === undefined ? null : options;
}

/** Rough stats for a player who has already cleared the floors below `floor`. */
export function devPlayerForFloor(floor: number): Player {
  const levels = Math.floor((floor - 1) / DEV_FLOOR_START.levelEvery);
  const maxHp = PLAYER_START.maxHp + levels * LEVEL_UP_MAX_HP;

  return {
    hp: maxHp,
    maxHp,
    shield: Math.min(
      ITEM_RULES.shieldMax,
      Math.floor((floor - 1) / DEV_FLOOR_START.shieldEvery) * ITEM_RULES.shieldPerItem,
    ),
    level: PLAYER_START.level + levels,
    xp: 0,
    gold: (floor - 1) * DEV_FLOOR_START.goldPerFloor,
    scrolls: PLAYER_START.scrolls + Math.floor((floor - 1) / DEV_FLOOR_START.scrollEvery),
  };
}

/** Starts a run from the dev options (falling back to a random seed). */
export function createDevRun(options: DevStartOptions, fallbackSeed: number): GameState {
  const seed = options.seed ?? fallbackSeed;
  const floor = options.floor ?? 1;

  if (floor === 1) return createRun(seed);

  return createFloorState(seed, floor, devPlayerForFloor(floor), {
    monstersSlain: 0,
    goldEarned: 0,
    goldSpent: 0,
    tilesRevealed: 0,
  });
}
