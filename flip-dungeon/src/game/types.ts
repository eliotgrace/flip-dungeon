export type MonsterId =
  'rat' | 'bat' | 'skeleton' | 'goblin' | 'ghost' | 'ogre' | 'dragon' | 'hydraHead' | 'hydraBody';

/** Difficulty presets; all modifiers live in config.ts. */
export type Difficulty = 'easy' | 'normal' | 'hard' | 'hell';

/** A player note on a hidden tile: “unknown” or a deduced monster type. */
export type TileMark = 'unknown' | MonsterId;

export type ItemId = 'gold' | 'potion' | 'shield' | 'scroll' | 'heart' | 'chest';

/** Offers available between floors (§2.8). */
export type ShopOfferId = 'potion' | 'scroll' | 'shield' | 'maxHp';

/** Meta-progression: a class chosen before the run. */
export type ClassId = 'adventurer' | 'knight' | 'rogue' | 'cleric';

/**
 * A relic that can be offered after floors 3 and 6. Relics are per-run; the
 * permanent unlock only adds it to the offer pool.
 */
export type RelicId =
  | 'vampireFang'
  | 'luckyCoin'
  | 'ironSkin'
  | 'scholarsQuill'
  | 'seersMonocle'
  | 'glassSword'
  | 'alchemistsFlask'
  | 'misersPouch'
  | 'bandolier'
  | 'treasureMap'
  | 'berserkersTotem'
  | 'cursedIdol';

export type AchievementId =
  | 'firstSteps'
  | 'dragonSlayer'
  | 'intoTheFire'
  | 'hydraHunter'
  | 'thrifty'
  | 'cleanSweep'
  | 'lightTouch'
  | 'untouchable'
  | 'deepPockets'
  | 'curator';

/** Three relic offers waiting on the between-floor summary. */
export interface RelicChoice {
  floor: number;
  offers: RelicId[];
}

/** The gem line on an end screen; stored so a reload cannot double-award. */
export interface GemBreakdown {
  floorsCompleted: number;
  floorsCleared: number;
  boss: number;
  base: number;
  difficultyMultiplier: number;
  cursedMultiplier: number;
  /** Run gems before achievement rewards. */
  total: number;
  achievementGems: number;
  /** total + achievementGems. */
  grandTotal: number;
}

export interface RunSummary {
  gems: GemBreakdown;
  achievements: AchievementId[];
  newUnlockAffordable: boolean;
}

export interface MetaState {
  version: number;
  gems: number;
  unlockedRelics: RelicId[];
  unlockedClasses: ClassId[];
  achievements: AchievementId[];
  selectedClass: ClassId;
  runs: number;
  wins: number;
  totalGemsEarned: number;
}

export type TileContent =
  | { kind: 'empty' }
  | {
      kind: 'monster';
      monster: MonsterId;
      power: number;
      alive: boolean;
      /** Multi-turn boss health; absent for one-hit monsters and the Easy Dragon. */
      bossHp?: number;
      bossMaxHp?: number;
    }
  | { kind: 'item'; item: ItemId; amount?: number; collected: boolean }
  | { kind: 'stairs' };

export interface Tile {
  content: TileContent;
  revealed: boolean;
  mark: TileMark | null;
  adjacentPower: number;
}

export interface Player {
  hp: number;
  maxHp: number;
  shield: number;
  level: number;
  xp: number;
  gold: number;
  scrolls: number;
}

export type Status = 'awaitingFirstTap' | 'playing' | 'shop' | 'dead' | 'won';

export interface RunStats {
  monstersSlain: number;
  goldEarned: number;
  /** Gold picked up from gold piles (drives Lucky Coin's rate). */
  goldPiles: number;
  /** Gold handed to shopkeepers (not loot lost to overflow). */
  goldSpent: number;
  tilesRevealed: number;
  /** Floors finished by descending, fully revealed. */
  floorsCleared: number;
  /** Floors finished with no monster defeated on that floor. */
  floorsWithoutFight: number;
  /** Highest gold total held at any moment. */
  maxGoldHeld: number;
  /** Dragons/Hydra bodies slain (drives the +5 gem line). */
  bossesSlain: number;
}

export interface GameState {
  version: number;
  difficulty: Difficulty;
  runSeed: number;
  floor: number;
  width: number;
  height: number;
  /** index = y * width + x */
  tiles: Tile[];
  player: Player;
  status: Status;
  stats: RunStats;
  /** Cumulative stats when the current floor began, for the floor summary. */
  floorStartStats: RunStats;
  /** Offers already bought in the current between-floor shop. */
  shopBought: ShopOfferId[];
  /** How many Max HP offers have been bought this run; drives the price rise. */
  maxHpBought: number;
  /** The class chosen for this run. */
  classId: ClassId;
  /** Per-run relics, in acquisition order. */
  relics: RelicId[];
  /** Relics unlocked before the run; the only pool the offers may draw from. */
  relicPool: RelicId[];
  /** Present while the floor 3/6 relic offer is unresolved. */
  relicChoice: RelicChoice | null;
  /** True once any HP during the current boss fight fell below 50%. */
  bossFightLow: boolean;
  /** Set exactly once when the run's gems/achievements are folded into meta. */
  runSummary?: RunSummary;
  /** True once a finished run has been written to best results. */
  resultRecorded: boolean;
  causeOfDeath?: MonsterId;
}

export type GameEvent =
  | { type: 'revealed'; indices: number[] }
  | {
      type: 'fought';
      index: number;
      monster: MonsterId;
      damage: number;
      absorbed: number;
      xp: number;
      /** Present on a multi-turn boss exchange. */
      bossDamage?: number;
      bossHp?: number;
      bossMaxHp?: number;
      killed?: boolean;
    }
  | { type: 'awakeDamage'; amount: number; absorbed: number; damage: number }
  | { type: 'hydraEnraged'; power: number; headsRemaining: number }
  | { type: 'hydraHeadsCleared' }
  | { type: 'collected'; index: number; item: ItemId; amount?: number }
  | { type: 'levelUp'; level: number }
  | { type: 'scrollUsed'; index: number }
  | { type: 'bought'; offer: ShopOfferId; price: number }
  | { type: 'relicChosen'; relic: RelicId | null }
  | { type: 'shopOpened'; floor: number }
  | { type: 'descended'; floor: number }
  | { type: 'chestAppeared'; index: number }
  | { type: 'died' }
  | { type: 'floorCleared' }
  | { type: 'won' };
