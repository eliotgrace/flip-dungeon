import { describe, expect, it } from 'vitest';
import {
  DEV_FLOOR_START,
  FINAL_FLOOR,
  ITEM_RULES,
  LEVEL_UP_MAX_HP,
  PLAYER_START,
  getFloorConfig,
} from '../src/config';
import { createDevRun, devPlayerForFloor, readDevOptions } from '../src/dev';

describe('readDevOptions', () => {
  it('parses a seed', () => {
    expect(readDevOptions('?seed=123')).toEqual({ seed: 123 });
  });

  it('parses a floor', () => {
    expect(readDevOptions('?floor=5')).toEqual({ floor: 5 });
  });

  it('parses both together', () => {
    expect(readDevOptions('?seed=42&floor=7')).toEqual({ seed: 42, floor: 7 });
  });

  it('returns null when no usable parameter is present', () => {
    expect(readDevOptions('')).toBeNull();
    expect(readDevOptions('?foo=bar')).toBeNull();
    expect(readDevOptions('?seed=abc')).toBeNull();
    expect(readDevOptions('?seed=')).toBeNull();
    expect(readDevOptions('?floor=0')).toBeNull();
    expect(readDevOptions(`?floor=${FINAL_FLOOR + 1}`)).toBeNull();
    expect(readDevOptions('?floor=5.5')).toBeNull();
    expect(readDevOptions('?floor=abc')).toBeNull();
  });

  it('keeps the valid parameter when the other one is invalid', () => {
    expect(readDevOptions('?seed=5&floor=99')).toEqual({ seed: 5 });
    expect(readDevOptions('?seed=abc&floor=3')).toEqual({ floor: 3 });
  });

  it('normalises the seed to an unsigned 32-bit integer', () => {
    expect(readDevOptions('?seed=4294967296')).toEqual({ seed: 0 });
    expect(readDevOptions('?seed=4294967295')).toEqual({ seed: 4294967295 });
  });
});

describe('devPlayerForFloor', () => {
  it('uses the normal starting stats on floor 1', () => {
    expect(devPlayerForFloor(1)).toEqual({ ...PLAYER_START });
  });

  it('scales level, HP, shield, gold and scrolls for a deeper floor', () => {
    const player = devPlayerForFloor(5);
    const levels = Math.floor((5 - 1) / DEV_FLOOR_START.levelEvery);

    expect(player.level).toBe(PLAYER_START.level + levels);
    expect(player.level).toBe(3);
    expect(player.maxHp).toBe(PLAYER_START.maxHp + levels * LEVEL_UP_MAX_HP);
    expect(player.maxHp).toBe(14);
    expect(player.hp).toBe(player.maxHp);
    expect(player.xp).toBe(0);
    expect(player.shield).toBe(3);
    expect(player.gold).toBe((5 - 1) * DEV_FLOOR_START.goldPerFloor);
    expect(player.scrolls).toBe(
      PLAYER_START.scrolls + Math.floor((5 - 1) / DEV_FLOOR_START.scrollEvery),
    );
  });

  it('never exceeds the shield cap on the deepest floor', () => {
    expect(devPlayerForFloor(FINAL_FLOOR).shield).toBe(ITEM_RULES.shieldMax);
  });
});

describe('createDevRun', () => {
  it('starts on the requested floor with the fallback seed', () => {
    const profile = getFloorConfig(5);
    const state = createDevRun({ floor: 5 }, 99);

    expect(state.floor).toBe(5);
    expect(state.runSeed).toBe(99);
    expect(state.status).toBe('awaitingFirstTap');
    expect(state.width).toBe(profile.cols);
    expect(state.height).toBe(profile.rows);
    expect(state.player).toEqual(devPlayerForFloor(5));
    expect(state.stats).toEqual({
      monstersSlain: 0,
      goldEarned: 0,
      goldSpent: 0,
      tilesRevealed: 0,
    });
  });

  it('prefers the explicit seed', () => {
    const state = createDevRun({ seed: 123, floor: 7 }, 99);

    expect(state.runSeed).toBe(123);
    expect(state.floor).toBe(7);
  });

  it('starts a normal floor-1 run when only a seed is given', () => {
    const state = createDevRun({ seed: 123 }, 99);

    expect(state.floor).toBe(1);
    expect(state.runSeed).toBe(123);
    expect(state.player).toEqual({ ...PLAYER_START });
  });
});
