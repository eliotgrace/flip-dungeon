import { FINAL_FLOOR, SAVE_VERSION, nextDifficulty } from './config';
import type {
  Difficulty,
  GameState,
  ItemId,
  MonsterId,
  Player,
  RunStats,
  ShopOfferId,
  Status,
  Tile,
  TileContent,
} from './game/types';

const SETTINGS_KEY = 'flipdungeon.settings';
const RUN_KEY = 'flipdungeon.run';
const BEST_KEY = 'flipdungeon.best';
const UNLOCKS_KEY = 'flipdungeon.unlocks';
const BEST_VERSION = 2;
const UNLOCK_VERSION = 1;

const DIFFICULTY_IDS: readonly Difficulty[] = ['easy', 'normal', 'hard', 'hell'];
const MONSTER_IDS: readonly MonsterId[] = [
  'rat',
  'bat',
  'skeleton',
  'goblin',
  'ghost',
  'ogre',
  'dragon',
  'hydraHead',
  'hydraBody',
];
const ITEM_IDS: readonly ItemId[] = ['gold', 'potion', 'shield', 'scroll', 'heart', 'chest'];
const SHOP_IDS: readonly ShopOfferId[] = ['potion', 'scroll', 'shield', 'maxHp'];
const STATUSES: readonly Status[] = ['awaitingFirstTap', 'playing', 'shop', 'dead', 'won'];

const DIFFICULTY_SET = new Set<string>(DIFFICULTY_IDS);
const MONSTER_SET = new Set<string>(MONSTER_IDS);
const ITEM_SET = new Set<string>(ITEM_IDS);
const SHOP_SET = new Set<string>(SHOP_IDS);
const STATUS_SET = new Set<string>(STATUSES);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isInt(value: unknown, min: number, max = Number.MAX_SAFE_INTEGER): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

function isDifficulty(value: unknown): value is Difficulty {
  return typeof value === 'string' && DIFFICULTY_SET.has(value);
}

function isMonsterId(value: unknown): value is MonsterId {
  return typeof value === 'string' && MONSTER_SET.has(value);
}

function isItemId(value: unknown): value is ItemId {
  return typeof value === 'string' && ITEM_SET.has(value);
}

function isShopOfferId(value: unknown): value is ShopOfferId {
  return typeof value === 'string' && SHOP_SET.has(value);
}

function isStatus(value: unknown): value is Status {
  return typeof value === 'string' && STATUS_SET.has(value);
}

function isPlayer(value: unknown): value is Player {
  if (!isRecord(value)) return false;
  return (
    isInt(value.hp, 0) &&
    isInt(value.maxHp, 1) &&
    value.hp <= value.maxHp &&
    isInt(value.shield, 0) &&
    isInt(value.level, 1) &&
    isInt(value.xp, 0) &&
    isInt(value.gold, 0) &&
    isInt(value.scrolls, 0)
  );
}

function isRunStats(value: unknown): value is RunStats {
  if (!isRecord(value)) return false;
  return (
    isInt(value.monstersSlain, 0) &&
    isInt(value.goldEarned, 0) &&
    isInt(value.goldSpent, 0) &&
    isInt(value.tilesRevealed, 0)
  );
}

function isTileContent(value: unknown): value is TileContent {
  if (!isRecord(value)) return false;

  switch (value.kind) {
    case 'empty':
    case 'stairs':
      return true;
    case 'monster': {
      const bossHp = value.bossHp;
      const bossMaxHp = value.bossMaxHp;
      const bossHpOk = bossHp === undefined || isInt(bossHp, 0);
      const bossMaxOk = bossMaxHp === undefined || isInt(bossMaxHp, 1);
      const bossOrderOk =
        typeof bossHp !== 'number' || typeof bossMaxHp !== 'number' || bossHp <= bossMaxHp;
      return (
        isMonsterId(value.monster) &&
        isInt(value.power, 0) &&
        typeof value.alive === 'boolean' &&
        bossHpOk &&
        bossMaxOk &&
        bossOrderOk
      );
    }
    case 'item':
      return (
        isItemId(value.item) &&
        (value.amount === undefined || isInt(value.amount, 1, 99)) &&
        typeof value.collected === 'boolean'
      );
    default:
      return false;
  }
}

function isTile(value: unknown): value is Tile {
  if (!isRecord(value)) return false;
  const mark = value.mark;
  return (
    (mark === null || mark === 'unknown' || isMonsterId(mark)) &&
    typeof value.revealed === 'boolean' &&
    isInt(value.adjacentPower, 0) &&
    isTileContent(value.content)
  );
}

/** Structural validation for a run loaded from storage. */
export function isGameState(value: unknown): value is GameState {
  if (!isRecord(value)) return false;
  if (value.version !== SAVE_VERSION) return false;
  if (!isDifficulty(value.difficulty)) return false;
  if (!isInt(value.runSeed, 0, 0xffffffff)) return false;
  if (!isInt(value.floor, 1, FINAL_FLOOR)) return false;
  if (!isInt(value.width, 1, 50) || !isInt(value.height, 1, 50)) return false;
  if (!isStatus(value.status)) return false;
  if (!isPlayer(value.player)) return false;
  if (!isRunStats(value.stats) || !isRunStats(value.floorStartStats)) return false;
  if (!isInt(value.maxHpBought, 0)) return false;
  if (typeof value.resultRecorded !== 'boolean') return false;
  if (value.causeOfDeath !== undefined && !isMonsterId(value.causeOfDeath)) return false;

  const tiles = value.tiles;
  if (!Array.isArray(tiles) || tiles.length !== value.width * value.height) return false;
  if (!tiles.every(isTile)) return false;

  const shopBought = value.shopBought;
  if (!Array.isArray(shopBought) || !shopBought.every(isShopOfferId)) return false;
  if (new Set(shopBought).size !== shopBought.length) return false;

  return true;
}

export interface BestResult {
  floor: number;
  level: number;
  gold: number;
  runs: number;
  wins: number;
}

export type BestBook = Record<Difficulty, BestResult>;

function emptyBest(): BestResult {
  return { floor: 0, level: 0, gold: 0, runs: 0, wins: 0 };
}

function emptyBestBook(): BestBook {
  return {
    easy: emptyBest(),
    normal: emptyBest(),
    hard: emptyBest(),
    hell: emptyBest(),
  };
}

function isBestResult(value: unknown): value is BestResult {
  if (!isRecord(value)) return false;
  return (
    isInt(value.floor, 0, FINAL_FLOOR) &&
    isInt(value.level, 0) &&
    isInt(value.gold, 0) &&
    isInt(value.runs, 0) &&
    isInt(value.wins, 0) &&
    value.wins <= value.runs
  );
}

function bestFrom(value: unknown): BestResult {
  return isBestResult(value)
    ? {
        floor: value.floor,
        level: value.level,
        gold: value.gold,
        runs: value.runs,
        wins: value.wins,
      }
    : emptyBest();
}

function readBestBook(): BestBook {
  try {
    const raw = localStorage.getItem(BEST_KEY);
    if (!raw) return emptyBestBook();

    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return emptyBestBook();

    // M4 stored one global best at version 1; keep it as the Normal best.
    if (parsed.version === 1) {
      const book = emptyBestBook();
      book.normal = bestFrom(parsed);
      return book;
    }

    if (parsed.version !== BEST_VERSION || !isRecord(parsed.byDifficulty)) {
      return emptyBestBook();
    }

    const book = emptyBestBook();
    for (const difficulty of DIFFICULTY_IDS) {
      book[difficulty] = bestFrom(parsed.byDifficulty[difficulty]);
    }
    return book;
  } catch {
    return emptyBestBook();
  }
}

function writeBestBook(book: BestBook): void {
  try {
    localStorage.setItem(BEST_KEY, JSON.stringify({ version: BEST_VERSION, byDifficulty: book }));
  } catch {
    // Not fatal: best results simply do not persist.
  }
}

export function readBestResult(difficulty: Difficulty): BestResult {
  return readBestBook()[difficulty];
}

/**
 * Folds one finished run into that difficulty's best result. The displayed best
 * is one coherent run (highest floor, then level, then gold); runs/wins count
 * every finished run. A win also unlocks the next difficulty.
 */
export function mergeBest(previous: BestResult, state: GameState, won: boolean): BestResult {
  const candidate = {
    floor: state.floor,
    level: state.player.level,
    gold: state.player.gold,
  };
  const better =
    candidate.floor > previous.floor ||
    (candidate.floor === previous.floor &&
      (candidate.level > previous.level ||
        (candidate.level === previous.level && candidate.gold > previous.gold)));

  return {
    floor: better ? candidate.floor : previous.floor,
    level: better ? candidate.level : previous.level,
    gold: better ? candidate.gold : previous.gold,
    runs: previous.runs + 1,
    wins: previous.wins + (won ? 1 : 0),
  };
}

export function recordRun(state: GameState, won: boolean): BestResult {
  const book = readBestBook();
  const next = mergeBest(book[state.difficulty], state, won);
  book[state.difficulty] = next;
  writeBestBook(book);

  if (won) unlockNext(state.difficulty);
  return next;
}

function normalizeUnlocks(values: readonly Difficulty[]): Difficulty[] {
  const set = new Set<Difficulty>(['easy', 'normal', ...values]);
  return DIFFICULTY_IDS.filter((difficulty) => set.has(difficulty));
}

function writeUnlocks(values: readonly Difficulty[]): void {
  try {
    localStorage.setItem(
      UNLOCKS_KEY,
      JSON.stringify({ version: UNLOCK_VERSION, unlocked: normalizeUnlocks(values) }),
    );
  } catch {
    // Not fatal: unlocks simply do not persist.
  }
}

export function readUnlocks(): Difficulty[] {
  try {
    const raw = localStorage.getItem(UNLOCKS_KEY);
    if (!raw) return normalizeUnlocks([]);

    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || parsed.version !== UNLOCK_VERSION || !Array.isArray(parsed.unlocked)) {
      return normalizeUnlocks([]);
    }

    return normalizeUnlocks(parsed.unlocked.filter(isDifficulty));
  } catch {
    return normalizeUnlocks([]);
  }
}

export function unlockNext(difficulty: Difficulty): void {
  const next = nextDifficulty(difficulty);
  if (!next) return;
  const unlocks = readUnlocks();
  if (unlocks.includes(next)) return;
  writeUnlocks([...unlocks, next]);
}

/** Dev-only helper for `?unlockAll=1`. */
export function unlockAllDifficulties(): void {
  writeUnlocks(DIFFICULTY_IDS);
}

/** Parses a saved-run envelope; returns null for missing, corrupt or old saves. */
export function decodeRun(raw: string | null): GameState | null {
  if (!raw) return null;

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || parsed.version !== SAVE_VERSION) return null;
    return isGameState(parsed.state) ? parsed.state : null;
  } catch {
    return null;
  }
}

export function loadRun(): GameState | null {
  try {
    const raw = localStorage.getItem(RUN_KEY);
    if (raw === null) return null;

    const state = decodeRun(raw);
    if (!state) localStorage.removeItem(RUN_KEY);
    return state;
  } catch {
    // Storage can throw in private browsing or when disabled.
    return null;
  }
}

export function saveRun(state: GameState): void {
  try {
    localStorage.setItem(
      RUN_KEY,
      JSON.stringify({ version: SAVE_VERSION, savedAt: Date.now(), state }),
    );
  } catch {
    // Not fatal: the run simply cannot be resumed after a refresh.
  }
}

export function clearRun(): void {
  try {
    localStorage.removeItem(RUN_KEY);
  } catch {
    // Nothing to clear when storage is unavailable.
  }
}

export type MotionSetting = 'system' | 'reduce' | 'full';

export interface Settings {
  hintDismissed: boolean;
  remainingPowerAssist: boolean;
  sound: boolean;
  motion: MotionSetting;
}

const DEFAULT_SETTINGS: Settings = {
  hintDismissed: false,
  remainingPowerAssist: false,
  sound: true,
  motion: 'system',
};

function isMotionSetting(value: unknown): value is MotionSetting {
  return value === 'system' || value === 'reduce' || value === 'full';
}

export function readSettings(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };

    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return { ...DEFAULT_SETTINGS };

    return {
      hintDismissed: parsed.hintDismissed === true,
      remainingPowerAssist: parsed.remainingPowerAssist === true,
      sound: parsed.sound !== false,
      motion: isMotionSetting(parsed.motion) ? parsed.motion : 'system',
    };
  } catch {
    // Storage can throw in private browsing or when disabled.
    return { ...DEFAULT_SETTINGS };
  }
}

function writeSettings(settings: Settings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Not fatal: the setting simply does not persist next session.
  }
}

export function isHintDismissed(): boolean {
  return readSettings().hintDismissed;
}

export function dismissHint(): void {
  writeSettings({ ...readSettings(), hintDismissed: true });
}

export function isAssistEnabled(): boolean {
  return readSettings().remainingPowerAssist;
}

export function setAssistEnabled(enabled: boolean): void {
  writeSettings({ ...readSettings(), remainingPowerAssist: enabled });
}

export function isSoundEnabled(): boolean {
  return readSettings().sound;
}

export function setSoundEnabled(enabled: boolean): void {
  writeSettings({ ...readSettings(), sound: enabled });
}

export function getMotionSetting(): MotionSetting {
  return readSettings().motion;
}

export function setMotionSetting(motion: MotionSetting): void {
  writeSettings({ ...readSettings(), motion });
}
