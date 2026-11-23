import type { ItemId, MonsterId, Player } from './game/types';

/** Bump when the persisted shape changes; older saves are discarded. */
export const SAVE_VERSION = 3;

export const PLAYER_START: Readonly<Player> = {
  hp: 10,
  maxHp: 10,
  shield: 0,
  level: 1,
  xp: 0,
  gold: 0,
  scrolls: 1,
};

export interface MonsterDefinition {
  name: string;
  power: number;
}

export const MONSTERS: Record<MonsterId, MonsterDefinition> = {
  rat: { name: 'Rat', power: 1 },
  bat: { name: 'Bat', power: 2 },
  skeleton: { name: 'Skeleton', power: 3 },
  goblin: { name: 'Goblin', power: 4 },
  ghost: { name: 'Ghost', power: 5 },
  ogre: { name: 'Ogre', power: 6 },
  dragon: { name: 'Dragon', power: 9 },
};

/** Loot that can be placed on a floor. The chest is spawned on floor 10, not generated. */
export type LootItemId = Exclude<ItemId, 'chest'>;

export const ITEM_RULES = {
  goldMin: 1,
  goldMax: 3,
  potionHeal: 4,
  shieldPerItem: 3,
  shieldMax: 6,
  shieldOverflowGold: 3,
  heartMaxHp: 2,
  heartHeal: 2,
} as const;

/** Between-floor shop (§2.8). All prices and amounts live here. */
export const SHOP = {
  potionHeal: ITEM_RULES.potionHeal,
  potionPrice: 3,
  scrollPrice: 5,
  shieldAmount: ITEM_RULES.shieldPerItem,
  shieldPrice: 8,
  maxHpAmount: 3,
  maxHpHeal: 3,
  maxHpPrice: 10,
} as const;

/** Progress & floor-clear balance (§2.7, §2.6). */
export const XP_PER_LEVEL = 5;
export const LEVEL_UP_MAX_HP = 2;
export const LEVEL_UP_HEAL = 4;
export const CLEAR_BONUS_GOLD = 5;

/** Radius of the safe area revealed by a Scroll of Sight (1 = 3x3, §2.5). */
export const SCROLL_RADIUS = 1;

/**
 * Dev-only `?floor=N` shortcut (see src/dev.ts): rough progression for a
 * player who has already cleared the floors below N. Not part of the game
 * balance proper, but kept here so the numbers stay in one place.
 */
export const DEV_FLOOR_START = {
  /** One level per this many floors already cleared. */
  levelEvery: 2,
  /** +3 shield per this many floors already cleared (capped by shieldMax). */
  shieldEvery: 3,
  /** Gold per floor already cleared. */
  goldPerFloor: 7,
  /** +1 scroll per this many floors already cleared. */
  scrollEvery: 2,
} as const;

export interface FloorConfig {
  cols: number;
  rows: number;
  monsters: { id: MonsterId; count: number }[];
  items: Record<LootItemId, number>;
  stairs: boolean;
}

const loot = (
  gold: number,
  potion: number,
  shield: number,
  scroll: number,
  heart: number,
): Record<LootItemId, number> => ({ gold, potion, shield, scroll, heart });

/** Hand-designed floor table from §4.2 of the design plan. Floor 1 is index 0. */
export const FLOORS: FloorConfig[] = [
  {
    cols: 6,
    rows: 8,
    monsters: [
      { id: 'rat', count: 5 },
      { id: 'bat', count: 1 },
      { id: 'skeleton', count: 1 },
    ],
    items: loot(4, 1, 0, 1, 0),
    stairs: true,
  },
  {
    cols: 6,
    rows: 8,
    monsters: [
      { id: 'rat', count: 5 },
      { id: 'bat', count: 3 },
      { id: 'skeleton', count: 1 },
    ],
    items: loot(4, 1, 1, 0, 0),
    stairs: true,
  },
  {
    cols: 6,
    rows: 8,
    monsters: [
      { id: 'rat', count: 3 },
      { id: 'bat', count: 2 },
      { id: 'skeleton', count: 2 },
      { id: 'goblin', count: 2 },
    ],
    items: loot(5, 1, 0, 1, 1),
    stairs: true,
  },
  {
    cols: 7,
    rows: 9,
    monsters: [
      { id: 'rat', count: 2 },
      { id: 'bat', count: 4 },
      { id: 'skeleton', count: 3 },
      { id: 'goblin', count: 2 },
      { id: 'ghost', count: 1 },
    ],
    items: loot(5, 2, 1, 0, 0),
    stairs: true,
  },
  {
    cols: 7,
    rows: 9,
    monsters: [
      { id: 'bat', count: 4 },
      { id: 'skeleton', count: 4 },
      { id: 'goblin', count: 3 },
      { id: 'ghost', count: 2 },
    ],
    items: loot(6, 2, 0, 1, 1),
    stairs: true,
  },
  {
    cols: 7,
    rows: 9,
    monsters: [
      { id: 'bat', count: 3 },
      { id: 'skeleton', count: 4 },
      { id: 'goblin', count: 4 },
      { id: 'ghost', count: 2 },
      { id: 'ogre', count: 1 },
    ],
    items: loot(6, 2, 1, 0, 0),
    stairs: true,
  },
  {
    cols: 7,
    rows: 9,
    monsters: [
      { id: 'bat', count: 3 },
      { id: 'skeleton', count: 4 },
      { id: 'goblin', count: 4 },
      { id: 'ghost', count: 3 },
      { id: 'ogre', count: 1 },
    ],
    items: loot(6, 2, 0, 1, 1),
    stairs: true,
  },
  {
    cols: 7,
    rows: 10,
    monsters: [
      { id: 'bat', count: 3 },
      { id: 'skeleton', count: 4 },
      { id: 'goblin', count: 4 },
      { id: 'ghost', count: 4 },
      { id: 'ogre', count: 2 },
    ],
    items: loot(7, 2, 1, 0, 0),
    stairs: true,
  },
  {
    cols: 7,
    rows: 10,
    monsters: [
      { id: 'skeleton', count: 4 },
      { id: 'goblin', count: 5 },
      { id: 'ghost', count: 5 },
      { id: 'ogre', count: 3 },
    ],
    items: loot(7, 3, 0, 1, 1),
    stairs: true,
  },
  {
    cols: 7,
    rows: 10,
    monsters: [
      { id: 'skeleton', count: 4 },
      { id: 'goblin', count: 4 },
      { id: 'ghost', count: 4 },
      { id: 'ogre', count: 5 },
      { id: 'dragon', count: 1 },
    ],
    items: loot(8, 3, 0, 1, 0),
    stairs: false,
  },
];

export const FINAL_FLOOR = FLOORS.length;

export function getFloorConfig(floor: number): FloorConfig {
  const config = FLOORS[floor - 1];
  if (!config) {
    throw new Error(`No floor config for floor ${floor} (valid: 1-${FLOORS.length}).`);
  }
  return config;
}
