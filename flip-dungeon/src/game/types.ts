export type MonsterId = 'rat' | 'bat' | 'skeleton' | 'goblin' | 'ghost' | 'ogre' | 'dragon';

/** A player note on a hidden tile: “unknown” or a deduced monster type. */
export type TileMark = 'unknown' | MonsterId;

export type ItemId = 'gold' | 'potion' | 'shield' | 'scroll' | 'heart' | 'chest';

export type TileContent =
  | { kind: 'empty' }
  | { kind: 'monster'; monster: MonsterId; power: number; alive: boolean }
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
  tilesRevealed: number;
}

export interface GameState {
  version: number;
  runSeed: number;
  floor: number;
  width: number;
  height: number;
  /** index = y * width + x */
  tiles: Tile[];
  player: Player;
  status: Status;
  stats: RunStats;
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
    }
  | { type: 'collected'; index: number; item: ItemId; amount?: number }
  | { type: 'levelUp'; level: number }
  | { type: 'scrollUsed'; index: number }
  | { type: 'descended'; floor: number }
  | { type: 'died' }
  | { type: 'floorCleared' }
  | { type: 'won' };
