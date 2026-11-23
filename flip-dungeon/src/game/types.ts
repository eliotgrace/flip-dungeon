export type MonsterId =
  'rat' | 'bat' | 'skeleton' | 'goblin' | 'ghost' | 'ogre' | 'dragon' | 'hydraHead' | 'hydraBody';

/** Difficulty presets; all modifiers live in config.ts. */
export type Difficulty = 'easy' | 'normal' | 'hard' | 'hell';

/** A player note on a hidden tile: “unknown” or a deduced monster type. */
export type TileMark = 'unknown' | MonsterId;

export type ItemId = 'gold' | 'potion' | 'shield' | 'scroll' | 'heart' | 'chest';

/** Offers available between floors (§2.8). */
export type ShopOfferId = 'potion' | 'scroll' | 'shield' | 'maxHp';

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
  /** Gold handed to shopkeepers (not loot lost to overflow). */
  goldSpent: number;
  tilesRevealed: number;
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
  | { type: 'shopOpened'; floor: number }
  | { type: 'descended'; floor: number }
  | { type: 'chestAppeared'; index: number }
  | { type: 'died' }
  | { type: 'floorCleared' }
  | { type: 'won' };
