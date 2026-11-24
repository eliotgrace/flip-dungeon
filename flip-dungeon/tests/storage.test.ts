import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SAVE_VERSION } from '../src/config';
import { buy, createRun, descend, reveal, setMark } from '../src/game/actions';
import type { GameState } from '../src/game/types';
import {
  addGems,
  clearRun,
  decodeRun,
  dismissHint,
  getMotionSetting,
  isAssistEnabled,
  isGameState,
  isHintDismissed,
  isSoundEnabled,
  loadRun,
  mergeBest,
  purchaseClass,
  purchaseRelic,
  readBestResult,
  readMeta,
  readSettings,
  readUnlocks,
  recordMetaRun,
  recordRun,
  saveRun,
  setAssistEnabled,
  setMotionSetting,
  setSelectedClass,
  setSoundEnabled,
  unlockAllDifficulties,
} from '../src/storage';

const RUN_KEY = 'flipdungeon.run';
const BEST_KEY = 'flipdungeon.best';
const UNLOCKS_KEY = 'flipdungeon.unlocks';
const SETTINGS_KEY = 'flipdungeon.settings';
const META_KEY = 'flipdungeon.meta';

function fakeStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key) => data.get(key) ?? null,
    key: (index) => [...data.keys()][index] ?? null,
    removeItem: (key) => data.delete(key),
    setItem: (key, value) => data.set(key, String(value)),
  };
}

beforeEach(() => {
  vi.stubGlobal('localStorage', fakeStorage());
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function hiddenIndex(state: GameState): number {
  const index = state.tiles.findIndex((tile) => !tile.revealed);
  if (index < 0) throw new Error('No hidden tile');
  return index;
}

function shopState(): GameState {
  let state = reveal(createRun(77, 1, 'easy'), 20).state;
  const stairs = state.tiles.findIndex((tile) => tile.content.kind === 'stairs');
  state = reveal(state, stairs).state;
  state = descend(state).state;
  state = { ...state, player: { ...state.player, gold: 10, hp: 5 } };
  return buy(state, 'potion').state;
}

function stateAt(
  floor: number,
  level: number,
  gold: number,
  difficulty: GameState['difficulty'] = 'normal',
): GameState {
  const state = createRun(1, 1, difficulty);
  return {
    ...state,
    floor,
    player: { ...state.player, level, gold },
  };
}

describe('run saves', () => {
  it('round-trips a generated floor with marks and stats', () => {
    let state = reveal(createRun(1234), 20).state;
    const index = hiddenIndex(state);
    state = setMark(state, index, 'bat').state;

    saveRun(state);

    expect(loadRun()).toEqual(state);
    expect(loadRun()?.tiles[index]?.mark).toBe('bat');
  });

  it('round-trips a shop visit, including purchases and shop stock', () => {
    const state = shopState();
    saveRun(state);

    const loaded = loadRun();

    expect(loaded).toEqual(state);
    expect(loaded?.difficulty).toBe('easy');
    expect(loaded?.status).toBe('shop');
    expect(loaded?.shopBought).toEqual(['potion']);
    expect(loaded?.stats.goldSpent).toBe(3);
    expect(loaded?.floorStartStats).toEqual(state.floorStartStats);
  });

  it('persists the finished-run flag used to avoid counting a run twice', () => {
    const state = { ...createRun(5), status: 'dead' as const, resultRecorded: true };
    saveRun(state);

    expect(loadRun()?.resultRecorded).toBe(true);
  });

  it('round-trips boss HP and the Max HP purchase count', () => {
    const base = createRun(1, 10, 'hell');
    const tiles = base.tiles.map((tile) => ({ ...tile, content: { ...tile.content } }));
    tiles[0] = {
      content: {
        kind: 'monster',
        monster: 'hydraBody',
        power: 2,
        alive: true,
        bossHp: 10,
        bossMaxHp: 14,
      },
      revealed: true,
      mark: null,
      adjacentPower: 0,
    };
    const state = { ...base, tiles, maxHpBought: 2 };

    saveRun(state);

    expect(loadRun()).toEqual(state);
    expect(loadRun()?.maxHpBought).toBe(2);
    expect(loadRun()?.tiles[0]?.content).toMatchObject({ bossHp: 10, bossMaxHp: 14 });
  });

  it('migrates a v5 run into the class/relic shape', () => {
    const current = reveal(createRun(31), 20).state;
    const legacyStats = {
      monstersSlain: current.stats.monstersSlain,
      goldEarned: current.stats.goldEarned,
      goldSpent: current.stats.goldSpent,
      tilesRevealed: current.stats.tilesRevealed,
    };
    const legacy = {
      ...current,
      version: 5,
      classId: undefined,
      relics: undefined,
      relicPool: undefined,
      relicChoice: undefined,
      bossFightLow: undefined,
      stats: legacyStats,
      floorStartStats: { ...legacyStats },
    };
    localStorage.setItem(RUN_KEY, JSON.stringify({ version: 5, savedAt: 0, state: legacy }));

    const loaded = loadRun();

    expect(loaded?.version).toBe(SAVE_VERSION);
    expect(loaded?.classId).toBe('adventurer');
    expect(loaded?.relics).toEqual([]);
    expect(loaded?.relicPool.length).toBeGreaterThan(0);
    expect(loaded?.stats.floorsCleared).toBe(0);
    expect(loaded?.stats.maxGoldHeld).toBe(loaded?.player.gold);
    expect(loaded?.bossFightLow).toBe(false);
  });

  it('clears the saved run', () => {
    saveRun(createRun(9));
    clearRun();

    expect(loadRun()).toBeNull();
    expect(localStorage.getItem(RUN_KEY)).toBeNull();
  });
});

describe('bad saves', () => {
  it('ignores and removes corrupt JSON', () => {
    localStorage.setItem(RUN_KEY, '{not json');

    expect(loadRun()).toBeNull();
    expect(localStorage.getItem(RUN_KEY)).toBeNull();
  });

  it('ignores and removes an old save version', () => {
    const state = createRun(1);
    localStorage.setItem(RUN_KEY, JSON.stringify({ version: 4, savedAt: 0, state }));

    expect(loadRun()).toBeNull();
    expect(localStorage.getItem(RUN_KEY)).toBeNull();
  });

  it('ignores and removes a structurally invalid state', () => {
    const state = createRun(1);
    const broken = {
      ...state,
      width: state.width + 1,
    };
    localStorage.setItem(
      RUN_KEY,
      JSON.stringify({ version: SAVE_VERSION, savedAt: 0, state: broken }),
    );

    expect(loadRun()).toBeNull();
    expect(localStorage.getItem(RUN_KEY)).toBeNull();
  });

  it('validates tile marks and content types', () => {
    const state = createRun(1);
    expect(isGameState(state)).toBe(true);

    const badMark = { ...state, tiles: state.tiles.map((tile) => ({ ...tile })) };
    badMark.tiles[0] = { ...badMark.tiles[0]!, mark: 'unicorn' as never };
    expect(isGameState(badMark)).toBe(false);

    const badContent = { ...state, tiles: state.tiles.map((tile) => ({ ...tile })) };
    badContent.tiles[0] = {
      ...badContent.tiles[0]!,
      content: { kind: 'monster', monster: 'dragon', power: -1, alive: true },
    };
    expect(isGameState(badContent)).toBe(false);

    const badBoss = { ...state, tiles: state.tiles.map((tile) => ({ ...tile })) };
    badBoss.tiles[0] = {
      ...badBoss.tiles[0]!,
      content: {
        kind: 'monster',
        monster: 'dragon',
        power: 6,
        alive: true,
        bossHp: 5,
        bossMaxHp: 2,
      },
    };
    expect(isGameState(badBoss)).toBe(false);

    expect(isGameState({ ...state, maxHpBought: undefined })).toBe(false);
    expect(isGameState({ ...state, difficulty: 'nightmare' })).toBe(false);
  });

  it('returns null for missing or empty input', () => {
    expect(decodeRun(null)).toBeNull();
    expect(decodeRun('')).toBeNull();
  });

  it('survives storage access throwing', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
      removeItem: () => {
        throw new Error('blocked');
      },
    });

    expect(() => saveRun(createRun(2))).not.toThrow();
    expect(loadRun()).toBeNull();
    expect(() => clearRun()).not.toThrow();
  });
});

describe('best results', () => {
  it('starts empty and records runs/wins and a coherent best run per difficulty', () => {
    expect(readBestResult('normal')).toEqual({ floor: 0, level: 0, gold: 0, runs: 0, wins: 0 });

    const first = recordRun(stateAt(3, 2, 10), false);
    expect(first).toEqual({ floor: 3, level: 2, gold: 10, runs: 1, wins: 0 });

    const lowerFloor = recordRun(stateAt(2, 9, 99), false);
    expect(lowerFloor).toEqual({ floor: 3, level: 2, gold: 10, runs: 2, wins: 0 });

    const win = recordRun(stateAt(5, 4, 2), true);
    expect(win).toEqual({ floor: 5, level: 4, gold: 2, runs: 3, wins: 1 });
    expect(readBestResult('normal')).toEqual(win);
    expect(readBestResult('easy')).toEqual({ floor: 0, level: 0, gold: 0, runs: 0, wins: 0 });
  });

  it('keeps the bookmarks separate per difficulty', () => {
    recordRun(stateAt(2, 2, 5, 'easy'), false);
    recordRun(stateAt(7, 6, 4, 'hard'), true);

    expect(readBestResult('easy')).toEqual({ floor: 2, level: 2, gold: 5, runs: 1, wins: 0 });
    expect(readBestResult('hard')).toEqual({ floor: 7, level: 6, gold: 4, runs: 1, wins: 1 });
    expect(readBestResult('normal').runs).toBe(0);
  });

  it('keeps floor/level/gold from the same run, never mixed', () => {
    const previous = { floor: 3, level: 8, gold: 30, runs: 4, wins: 1 };
    const next = mergeBest(previous, stateAt(4, 5, 7), false);

    expect(next).toEqual({ floor: 4, level: 5, gold: 7, runs: 5, wins: 1 });
  });

  it('falls back to defaults for corrupt best data', () => {
    localStorage.setItem(BEST_KEY, '{oops');
    expect(readBestResult('normal')).toEqual({
      floor: 0,
      level: 0,
      gold: 0,
      runs: 0,
      wins: 0,
    });

    localStorage.setItem(BEST_KEY, JSON.stringify({ version: 2, runs: 2, wins: 5 }));
    expect(readBestResult('normal')).toEqual({
      floor: 0,
      level: 0,
      gold: 0,
      runs: 0,
      wins: 0,
    });
  });

  it('migrates the old single M4 best into Normal', () => {
    localStorage.setItem(
      BEST_KEY,
      JSON.stringify({ version: 1, floor: 9, level: 8, gold: 30, runs: 4, wins: 1 }),
    );

    expect(readBestResult('normal')).toEqual({
      floor: 9,
      level: 8,
      gold: 30,
      runs: 4,
      wins: 1,
    });
    expect(readBestResult('hard').runs).toBe(0);
  });
});

describe('difficulty unlocks', () => {
  it('starts with Easy and Normal unlocked', () => {
    expect(readUnlocks()).toEqual(['easy', 'normal']);
  });

  it('unlocks Hard after winning Normal, and Hell after winning Hard', () => {
    recordRun(stateAt(10, 7, 10, 'normal'), true);
    expect(readUnlocks()).toEqual(['easy', 'normal', 'hard']);

    recordRun(stateAt(10, 7, 10, 'hard'), true);
    expect(readUnlocks()).toEqual(['easy', 'normal', 'hard', 'hell']);
  });

  it('does not unlock from a loss', () => {
    recordRun(stateAt(10, 7, 10, 'hard'), false);
    expect(readUnlocks()).toEqual(['easy', 'normal']);
  });

  it('persists and can be unlocked wholesale for dev', () => {
    localStorage.setItem(UNLOCKS_KEY, JSON.stringify({ version: 1, unlocked: ['hard'] }));
    expect(readUnlocks()).toEqual(['easy', 'normal', 'hard']);

    unlockAllDifficulties();
    expect(readUnlocks()).toEqual(['easy', 'normal', 'hard', 'hell']);
  });

  it('falls back to easy/normal for corrupt unlock data', () => {
    localStorage.setItem(UNLOCKS_KEY, '{oops');
    expect(readUnlocks()).toEqual(['easy', 'normal']);
  });
});

describe('meta progression', () => {
  it('starts with free relics, Adventurer and no gems', () => {
    const meta = readMeta();

    expect(meta.gems).toBe(0);
    expect(meta.unlockedClasses).toEqual(['adventurer']);
    expect(meta.unlockedRelics).toEqual(['vampireFang', 'luckyCoin', 'ironSkin', 'scholarsQuill']);
    expect(meta.achievements).toEqual([]);
    expect(localStorage.getItem(META_KEY)).not.toBeNull();
  });

  it('retroactively awards achievements proven by best results', () => {
    localStorage.setItem(
      BEST_KEY,
      JSON.stringify({
        version: 2,
        byDifficulty: {
          easy: { floor: 3, level: 2, gold: 1, runs: 1, wins: 0 },
          normal: { floor: 10, level: 7, gold: 20, runs: 2, wins: 1 },
          hard: { floor: 10, level: 7, gold: 10, runs: 1, wins: 1 },
          hell: { floor: 0, level: 0, gold: 0, runs: 0, wins: 0 },
        },
      }),
    );

    const meta = readMeta();

    expect(meta.achievements).toEqual(
      expect.arrayContaining(['firstSteps', 'dragonSlayer', 'intoTheFire']),
    );
    expect(meta.gems).toBe(28);
    expect(meta.totalGemsEarned).toBe(28);
  });

  it('buys relic and class unlocks and remembers the selected class', () => {
    addGems(100);

    const relic = purchaseRelic('seersMonocle');
    // 100 - 15, plus the 5-gem Curator achievement for the fifth relic.
    expect(relic.gems).toBe(90);
    expect(relic.unlockedRelics).toContain('seersMonocle');
    expect(relic.achievements).toContain('curator');

    const cls = purchaseClass('knight');
    expect(cls.gems).toBe(60);
    expect(cls.unlockedClasses).toContain('knight');

    expect(setSelectedClass('knight').selectedClass).toBe('knight');
  });

  it('does not buy an unlock when gems are short', () => {
    const before = readMeta();
    const after = purchaseRelic('cursedIdol');

    expect(after.gems).toBe(before.gems);
    expect(after.unlockedRelics).not.toContain('cursedIdol');
  });

  it('folds a finished run into gems and achievements once', () => {
    const base = createRun(5, 5, 'hard');
    const state = {
      ...base,
      status: 'dead' as const,
      stats: { ...base.stats, floorsCleared: 2 },
    };

    const first = recordMetaRun(state, false);

    expect(first.summary.gems.floorsCompleted).toBe(4);
    expect(first.summary.gems.floorsCleared).toBe(2);
    expect(first.summary.gems.total).toBe(9);
    expect(first.summary.achievements).toContain('firstSteps');
    expect(first.meta.gems).toBe(first.summary.gems.grandTotal);
    expect(readMeta().gems).toBe(first.meta.gems);
  });
});

describe('settings', () => {
  it('persists the assist, hint, sound and motion flags', () => {
    expect(isAssistEnabled()).toBe(false);
    expect(isHintDismissed()).toBe(false);
    expect(isSoundEnabled()).toBe(true);
    expect(getMotionSetting()).toBe('system');

    setAssistEnabled(true);
    dismissHint();
    setSoundEnabled(false);
    setMotionSetting('reduce');

    expect(isAssistEnabled()).toBe(true);
    expect(isHintDismissed()).toBe(true);
    expect(isSoundEnabled()).toBe(false);
    expect(getMotionSetting()).toBe('reduce');
  });

  it('falls back to defaults for corrupt settings', () => {
    localStorage.setItem(SETTINGS_KEY, 'not json');

    expect(isAssistEnabled()).toBe(false);
    expect(isHintDismissed()).toBe(false);
    expect(isSoundEnabled()).toBe(true);
    expect(getMotionSetting()).toBe('system');
    expect(readSettings()).toEqual({
      hintDismissed: false,
      remainingPowerAssist: false,
      sound: true,
      motion: 'system',
    });
  });

  it('repairs invalid motion values without losing other settings', () => {
    localStorage.setItem(
      SETTINGS_KEY,
      JSON.stringify({ hintDismissed: true, remainingPowerAssist: true, motion: 'wild' }),
    );

    expect(readSettings()).toEqual({
      hintDismissed: true,
      remainingPowerAssist: true,
      sound: true,
      motion: 'system',
    });
  });
});
