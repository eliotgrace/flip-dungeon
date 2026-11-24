import {
  ACHIEVEMENTS,
  ACHIEVEMENT_ORDER,
  CLASSES,
  CLASS_ORDER,
  FINAL_FLOOR,
  FREE_RELICS,
  RELIC_ORDER,
  RELICS,
  SAVE_VERSION,
  nextDifficulty,
} from './config';
import { buildRunSummary, newAchievementsForRun } from './game/meta';
import type {
  AchievementId,
  ClassId,
  Difficulty,
  GameState,
  GemBreakdown,
  ItemId,
  MetaState,
  MonsterId,
  Player,
  RelicChoice,
  RelicId,
  RunStats,
  RunSummary,
  ShopOfferId,
  Status,
  Tile,
  TileContent,
} from './game/types';

const SETTINGS_KEY = 'flipdungeon.settings';
const RUN_KEY = 'flipdungeon.run';
const BEST_KEY = 'flipdungeon.best';
const UNLOCKS_KEY = 'flipdungeon.unlocks';
const META_KEY = 'flipdungeon.meta';
const BEST_VERSION = 2;
const UNLOCK_VERSION = 1;
const META_VERSION = 1;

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
const RELIC_IDS: readonly RelicId[] = RELIC_ORDER;
const CLASS_IDS: readonly ClassId[] = CLASS_ORDER;
const ACHIEVEMENT_IDS: readonly AchievementId[] = ACHIEVEMENT_ORDER;

const DIFFICULTY_SET = new Set<string>(DIFFICULTY_IDS);
const MONSTER_SET = new Set<string>(MONSTER_IDS);
const ITEM_SET = new Set<string>(ITEM_IDS);
const SHOP_SET = new Set<string>(SHOP_IDS);
const STATUS_SET = new Set<string>(STATUSES);
const RELIC_SET = new Set<string>(RELIC_IDS);
const CLASS_SET = new Set<string>(CLASS_IDS);
const ACHIEVEMENT_SET = new Set<string>(ACHIEVEMENT_IDS);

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

function isRelicId(value: unknown): value is RelicId {
  return typeof value === 'string' && RELIC_SET.has(value);
}

function isClassId(value: unknown): value is ClassId {
  return typeof value === 'string' && CLASS_SET.has(value);
}

function isAchievementId(value: unknown): value is AchievementId {
  return typeof value === 'string' && ACHIEVEMENT_SET.has(value);
}

function isUniqueRelicArray(value: unknown): value is RelicId[] {
  return Array.isArray(value) && value.every(isRelicId) && new Set(value).size === value.length;
}

function isRelicChoice(value: unknown): value is RelicChoice {
  return (
    isRecord(value) &&
    isInt(value.floor, 1, FINAL_FLOOR) &&
    Array.isArray(value.offers) &&
    value.offers.every(isRelicId) &&
    new Set(value.offers).size === value.offers.length
  );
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
    isInt(value.goldPiles, 0) &&
    isInt(value.goldSpent, 0) &&
    isInt(value.tilesRevealed, 0) &&
    isInt(value.floorsCleared, 0) &&
    isInt(value.floorsWithoutFight, 0) &&
    isInt(value.maxGoldHeld, 0) &&
    isInt(value.bossesSlain, 0)
  );
}

function isGemBreakdown(value: unknown): value is GemBreakdown {
  if (!isRecord(value)) return false;
  return (
    isInt(value.floorsCompleted, 0) &&
    isInt(value.floorsCleared, 0) &&
    isInt(value.boss, 0) &&
    isInt(value.base, 0) &&
    typeof value.difficultyMultiplier === 'number' &&
    typeof value.cursedMultiplier === 'number' &&
    isInt(value.total, 0) &&
    isInt(value.achievementGems, 0) &&
    isInt(value.grandTotal, 0)
  );
}

function isRunSummary(value: unknown): value is RunSummary {
  return (
    isRecord(value) &&
    isGemBreakdown(value.gems) &&
    Array.isArray(value.achievements) &&
    value.achievements.every(isAchievementId) &&
    new Set(value.achievements).size === value.achievements.length &&
    typeof value.newUnlockAffordable === 'boolean'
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
  if (!isClassId(value.classId)) return false;
  if (!isUniqueRelicArray(value.relics)) return false;
  if (!isUniqueRelicArray(value.relicPool)) return false;
  if (value.relicChoice !== null && !isRelicChoice(value.relicChoice)) return false;
  if (typeof value.bossFightLow !== 'boolean') return false;
  if (value.runSummary !== undefined && !isRunSummary(value.runSummary)) return false;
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

function emptyMeta(): MetaState {
  return {
    version: META_VERSION,
    gems: 0,
    unlockedRelics: [...FREE_RELICS],
    unlockedClasses: ['adventurer'],
    achievements: [],
    selectedClass: 'adventurer',
    runs: 0,
    wins: 0,
    totalGemsEarned: 0,
  };
}

function sanitizeMeta(value: unknown): MetaState | null {
  if (!isRecord(value) || value.version !== META_VERSION) return null;

  const relics = new Set<RelicId>(FREE_RELICS);
  if (Array.isArray(value.unlockedRelics)) {
    for (const id of value.unlockedRelics) if (isRelicId(id)) relics.add(id);
  }
  const classes = new Set<ClassId>(['adventurer']);
  if (Array.isArray(value.unlockedClasses)) {
    for (const id of value.unlockedClasses) if (isClassId(id)) classes.add(id);
  }
  const achievements = new Set<AchievementId>();
  if (Array.isArray(value.achievements)) {
    for (const id of value.achievements) if (isAchievementId(id)) achievements.add(id);
  }

  const selectedClass =
    isClassId(value.selectedClass) && classes.has(value.selectedClass)
      ? value.selectedClass
      : 'adventurer';

  return {
    version: META_VERSION,
    gems: isInt(value.gems, 0) ? value.gems : 0,
    unlockedRelics: RELIC_IDS.filter((id) => relics.has(id)),
    unlockedClasses: CLASS_IDS.filter((id) => classes.has(id)),
    achievements: ACHIEVEMENT_IDS.filter((id) => achievements.has(id)),
    selectedClass,
    runs: isInt(value.runs, 0) ? value.runs : 0,
    wins: isInt(value.wins, 0) ? value.wins : 0,
    totalGemsEarned: isInt(value.totalGemsEarned, 0) ? value.totalGemsEarned : 0,
  };
}

function writeMeta(meta: MetaState): void {
  try {
    localStorage.setItem(META_KEY, JSON.stringify(meta));
  } catch {
    // Not fatal: meta progress simply does not persist.
  }
}

function awardAchievement(meta: MetaState, id: AchievementId): MetaState {
  if (meta.achievements.includes(id)) return meta;
  return {
    ...meta,
    gems: meta.gems + ACHIEVEMENTS[id].reward,
    totalGemsEarned: meta.totalGemsEarned + ACHIEVEMENTS[id].reward,
    achievements: [...meta.achievements, id],
  };
}

/** Achievements that old best-result/unlock data can prove. */
function retroactiveAchievements(meta: MetaState, best: BestBook): AchievementId[] {
  const earned = new Set(meta.achievements);
  const missing: AchievementId[] = [];
  const add = (id: AchievementId): void => {
    if (!earned.has(id)) missing.push(id);
  };

  if (DIFFICULTY_IDS.some((difficulty) => best[difficulty].floor >= 3)) add('firstSteps');
  if (best.normal.wins > 0) add('dragonSlayer');
  if (best.hard.wins > 0) add('intoTheFire');
  if (best.hell.wins > 0) add('hydraHunter');
  if (DIFFICULTY_IDS.some((difficulty) => best[difficulty].gold >= 100)) add('deepPockets');
  if (meta.unlockedRelics.length >= 5) add('curator');

  return missing;
}

/** Loads persistent meta, creating/migrating it and awarding provable achievements. */
export function readMeta(): MetaState {
  let meta = emptyMeta();
  try {
    const raw = localStorage.getItem(META_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      meta = sanitizeMeta(parsed) ?? emptyMeta();
    }

    for (const id of retroactiveAchievements(meta, readBestBook())) {
      meta = awardAchievement(meta, id);
    }
    writeMeta(meta);
  } catch {
    // Keep the in-memory defaults when storage is unavailable.
  }
  return meta;
}

/** Spends gems on a relic unlock. Returns the updated meta (unchanged on failure). */
export function purchaseRelic(id: RelicId): MetaState {
  let meta = readMeta();
  if (meta.unlockedRelics.includes(id)) return meta;
  const cost = RELICS[id].cost;
  if (cost <= 0 || meta.gems < cost) return meta;

  meta = {
    ...meta,
    gems: meta.gems - cost,
    unlockedRelics: RELIC_IDS.filter(
      (relic) => meta.unlockedRelics.includes(relic) || relic === id,
    ),
  };
  if (meta.unlockedRelics.length >= 5) meta = awardAchievement(meta, 'curator');
  writeMeta(meta);
  return meta;
}

/** Spends gems on a class unlock. Returns the updated meta (unchanged on failure). */
export function purchaseClass(id: ClassId): MetaState {
  const meta = readMeta();
  if (meta.unlockedClasses.includes(id)) return meta;
  const cost = CLASSES[id].cost;
  if (cost <= 0 || meta.gems < cost) return meta;

  const next = {
    ...meta,
    gems: meta.gems - cost,
    unlockedClasses: CLASS_IDS.filter((cls) => meta.unlockedClasses.includes(cls) || cls === id),
  };
  writeMeta(next);
  return next;
}

export function setSelectedClass(id: ClassId): MetaState {
  const meta = readMeta();
  if (!meta.unlockedClasses.includes(id)) return meta;
  const next = { ...meta, selectedClass: id };
  writeMeta(next);
  return next;
}

/** Dev-only `?gems=N` helper. */
export function addGems(amount: number): MetaState {
  const meta = readMeta();
  const next = {
    ...meta,
    gems: meta.gems + Math.max(0, Math.floor(amount)),
    totalGemsEarned: meta.totalGemsEarned + Math.max(0, Math.floor(amount)),
  };
  writeMeta(next);
  return next;
}

export interface RecordMetaResult {
  meta: MetaState;
  summary: RunSummary;
}

/**
 * Folds one finished run into meta: gem formula, one-time achievements and the
 * "new unlock affordable" hint. The caller stores `summary` on the run so a
 * reload of the end screen never awards twice.
 */
export function recordMetaRun(state: GameState, won: boolean): RecordMetaResult {
  const meta = readMeta();
  const achievements = newAchievementsForRun(state, meta);
  const summary = buildRunSummary(state, meta, achievements);
  const next = {
    ...meta,
    gems: meta.gems + summary.gems.grandTotal,
    achievements: [...meta.achievements, ...achievements],
    runs: meta.runs + 1,
    wins: meta.wins + (won ? 1 : 0),
    totalGemsEarned: meta.totalGemsEarned + summary.gems.grandTotal,
  };
  writeMeta(next);
  return { meta: next, summary };
}

function migrateLegacyStats(value: unknown, gold = 0): unknown {
  if (!isRecord(value)) return value;
  return {
    ...value,
    goldPiles: isInt(value.goldPiles, 0) ? value.goldPiles : 0,
    floorsCleared: isInt(value.floorsCleared, 0) ? value.floorsCleared : 0,
    floorsWithoutFight: isInt(value.floorsWithoutFight, 0) ? value.floorsWithoutFight : 0,
    maxGoldHeld: isInt(value.maxGoldHeld, 0) ? value.maxGoldHeld : gold,
    bossesSlain: isInt(value.bossesSlain, 0) ? value.bossesSlain : 0,
  };
}

/**
 * v5 saves predate classes/relics and the extra run counters. Add neutral
 * defaults so an in-progress run still resumes; best results and unlocks live
 * in their own keys and are untouched.
 */
function migrateLegacyState(value: unknown): unknown {
  if (!isRecord(value)) return value;
  const player = isRecord(value.player) ? value.player : {};
  const gold = isInt(player.gold, 0) ? player.gold : 0;
  return {
    ...value,
    version: SAVE_VERSION,
    classId: 'adventurer',
    relics: [],
    relicPool: [...FREE_RELICS],
    relicChoice: null,
    bossFightLow: false,
    stats: migrateLegacyStats(value.stats, gold),
    floorStartStats: migrateLegacyStats(value.floorStartStats, 0),
  };
}

/** Parses a saved-run envelope; returns null for missing, corrupt or older saves. */
export function decodeRun(raw: string | null): GameState | null {
  if (!raw) return null;

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return null;
    if (parsed.version === SAVE_VERSION) {
      return isGameState(parsed.state) ? parsed.state : null;
    }
    if (parsed.version === 5) {
      const migrated = migrateLegacyState(parsed.state);
      return isGameState(migrated) ? migrated : null;
    }
    return null;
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
