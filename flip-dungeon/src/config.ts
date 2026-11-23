import type { Difficulty, ItemId, MonsterId, Player } from './game/types';

/** Bump when the persisted shape changes; older saves are discarded. */
export const SAVE_VERSION = 5;

export const PLAYER_START: Readonly<Player> = {
  hp: 10,
  maxHp: 10,
  shield: 0,
  level: 1,
  xp: 0,
  gold: 0,
  scrolls: 1,
};

export type ShopSchedule = 'all' | readonly number[];
export type PotionModifier = 'base' | 'minus-one' | 'half';
export type BoardScrollModifier = 'base' | 'none';
export type ExtraMonsterModifier = 'none' | 'weakest-early' | 'percent-15' | 'percent-25';

export interface DifficultyPreset {
  id: Difficulty;
  name: string;
  description: string;
  shopFloors: ShopSchedule;
  goldMultiplier: number;
  shopPriceMultiplier: number;
  potionModifier: PotionModifier;
  scrollCap: number;
  boardScrolls: BoardScrollModifier;
  extraMonsters: ExtraMonsterModifier;
  levelUpHeal: number;
  startingHp: number;
  dragonPower: number;
  /** Dragon boss HP; 0 keeps the Easy single-hit Dragon. */
  dragonBossHp: number;
  /** Hydra body boss HP (Hell only). */
  hydraBossHp: number;
  hydraHeadPower: number;
  hydraBodyPower: number;
}

/** Difficulty presets, applied as modifiers on top of the base floor table (§4.4). */
export const DIFFICULTIES: Record<Difficulty, DifficultyPreset> = {
  easy: {
    id: 'easy',
    name: 'Easy',
    description: 'Shops after every floor, full gold and a gentler Dragon.',
    shopFloors: 'all',
    goldMultiplier: 1,
    shopPriceMultiplier: 1,
    potionModifier: 'base',
    scrollCap: 3,
    boardScrolls: 'base',
    extraMonsters: 'none',
    levelUpHeal: 4,
    startingHp: 10,
    dragonPower: 12,
    dragonBossHp: 0,
    hydraBossHp: 0,
    hydraHeadPower: 0,
    hydraBodyPower: 0,
  },
  normal: {
    id: 'normal',
    name: 'Normal',
    description: 'Less gold, pricier shops, extra early monsters and a stronger Dragon.',
    shopFloors: 'all',
    goldMultiplier: 0.75,
    shopPriceMultiplier: 1.25,
    potionModifier: 'base',
    scrollCap: 3,
    boardScrolls: 'base',
    extraMonsters: 'weakest-early',
    levelUpHeal: 4,
    startingHp: 10,
    dragonPower: 6,
    dragonBossHp: 20,
    hydraBossHp: 0,
    hydraHeadPower: 0,
    hydraBodyPower: 0,
  },
  hard: {
    id: 'hard',
    name: 'Hard',
    description: 'Few shops, scarce gold, fewer potions and a low starting HP.',
    shopFloors: [3, 6, 9],
    goldMultiplier: 0.45,
    shopPriceMultiplier: 1.4,
    potionModifier: 'half',
    scrollCap: 2,
    boardScrolls: 'base',
    extraMonsters: 'percent-15',
    levelUpHeal: 4,
    startingHp: 8,
    dragonPower: 3,
    dragonBossHp: 25,
    hydraBossHp: 0,
    hydraHeadPower: 0,
    hydraBodyPower: 0,
  },
  hell: {
    id: 'hell',
    name: 'Hell',
    description: 'Late, expensive shops, half gold and a 25-power Dragon.',
    shopFloors: [5, 8, 9],
    goldMultiplier: 0.5,
    shopPriceMultiplier: 1.45,
    potionModifier: 'base',
    scrollCap: 1,
    boardScrolls: 'none',
    extraMonsters: 'percent-25',
    levelUpHeal: 2,
    startingHp: 8,
    dragonPower: 25,
    dragonBossHp: 0,
    hydraBossHp: 14,
    hydraHeadPower: 0,
    hydraBodyPower: 2,
  },
};

export const DIFFICULTY_ORDER: readonly Difficulty[] = ['easy', 'normal', 'hard', 'hell'];

export function difficultyPreset(difficulty: Difficulty): DifficultyPreset {
  return DIFFICULTIES[difficulty];
}

export function startingPlayer(difficulty: Difficulty): Player {
  const hp = DIFFICULTIES[difficulty].startingHp;
  return { ...PLAYER_START, hp, maxHp: hp };
}

export function levelUpHeal(difficulty: Difficulty): number {
  return DIFFICULTIES[difficulty].levelUpHeal;
}

export function monsterPower(monster: MonsterId, difficulty: Difficulty): number {
  if (monster === 'dragon') return DIFFICULTIES[difficulty].dragonPower;
  if (monster === 'hydraHead') return DIFFICULTIES[difficulty].hydraHeadPower;
  if (monster === 'hydraBody') return DIFFICULTIES[difficulty].hydraBodyPower;
  return MONSTERS[monster].power;
}

/** Boss HP for a monster on a difficulty, or undefined for a one-hit monster. */
export function bossHpFor(monster: MonsterId, difficulty: Difficulty): number | undefined {
  if (monster === 'dragon') {
    const hp = DIFFICULTIES[difficulty].dragonBossHp;
    return hp > 0 ? hp : undefined;
  }
  if (monster === 'hydraBody') {
    const hp = DIFFICULTIES[difficulty].hydraBossHp;
    return hp > 0 ? hp : undefined;
  }
  return undefined;
}

export function scrollCarryCap(difficulty: Difficulty): number {
  return DIFFICULTIES[difficulty].scrollCap;
}

export function scaleGold(amount: number, difficulty: Difficulty): number {
  return Math.round(amount * DIFFICULTIES[difficulty].goldMultiplier);
}

export function scaledShopPrice(basePrice: number, difficulty: Difficulty): number {
  return Math.max(1, Math.round(basePrice * DIFFICULTIES[difficulty].shopPriceMultiplier));
}

export function nextDifficulty(difficulty: Difficulty): Difficulty | null {
  const index = DIFFICULTY_ORDER.indexOf(difficulty);
  return index >= 0 && index < DIFFICULTY_ORDER.length - 1 ? DIFFICULTY_ORDER[index + 1]! : null;
}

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
  hydraHead: { name: 'Hydra Head', power: 0 },
  hydraBody: { name: 'Hydra Body', power: 2 },
};

/** The Hydra has one body and this many heads (Hell only). */
export const HYDRA_HEAD_COUNT = 4;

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
  /** Each Max HP purchase in a run raises the next price by this much. */
  maxHpPriceStep: 4,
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

/** Whether the between-floor shop opens after `floor` on this difficulty. */
export function hasShopAfter(difficulty: Difficulty, floor: number): boolean {
  if (floor < 1 || floor >= FINAL_FLOOR) return false;
  const schedule = DIFFICULTIES[difficulty].shopFloors;
  return schedule === 'all' || schedule.includes(floor);
}

/**
 * True when at least one shop still opens after this floor. Gold has no use
 * once the run's last shop is behind the player, so final-floor boards skip
 * gold, clear bonuses are not awarded, and scrolls at the cap stay put.
 */
export function hasShopLater(difficulty: Difficulty, floor: number): boolean {
  for (let next = floor; next < FINAL_FLOOR; next += 1) {
    if (hasShopAfter(difficulty, next)) return true;
  }
  return false;
}

function extraMonsterCounts(
  monsters: FloorConfig['monsters'],
  difficulty: Difficulty,
  floor: number,
): FloorConfig['monsters'] {
  const adjusted = monsters.map((entry) => ({ ...entry }));
  const modifier = DIFFICULTIES[difficulty].extraMonsters;
  if (modifier === 'none' || adjusted.length === 0) return adjusted;

  if (modifier === 'weakest-early') {
    if (floor > 3) return adjusted;
    let weakest = 0;
    for (let index = 1; index < adjusted.length; index += 1) {
      if (MONSTERS[adjusted[index]!.id].power < MONSTERS[adjusted[weakest]!.id].power) {
        weakest = index;
      }
    }
    adjusted[weakest]!.count += 1;
    return adjusted;
  }

  const total = adjusted.reduce((sum, entry) => sum + entry.count, 0);
  const share = modifier === 'percent-15' ? 0.15 : 0.25;
  const extra = Math.round(total * share);
  // The Dragon is a single boss, never part of the percentage spread.
  const candidates = adjusted.filter((entry) => entry.id !== 'dragon');
  if (candidates.length === 0) return adjusted;
  for (let index = 0; index < extra; index += 1) {
    candidates[index % candidates.length]!.count += 1;
  }
  return adjusted;
}

function adjustedPotionCount(base: number, difficulty: Difficulty): number {
  const modifier = DIFFICULTIES[difficulty].potionModifier;
  if (modifier === 'minus-one') return Math.max(1, base - 1);
  if (modifier === 'half') return Math.max(0, Math.floor(base / 2));
  return base;
}

/**
 * The base hand-designed floor with the selected difficulty's modifiers applied:
 * extra monsters, extra/missing potions, and the board scroll rule. It does not
 * alter board dimensions; Dragon power is handled by `monsterPower`.
 */
export function getFloorConfigForDifficulty(difficulty: Difficulty, floor: number): FloorConfig {
  const base = getFloorConfig(floor);
  let monsters = extraMonsterCounts(base.monsters, difficulty, floor);

  // Hell swaps the final Dragon for the Hydra body plus its heads.
  if (difficulty === 'hell' && floor === FINAL_FLOOR) {
    monsters = [
      ...monsters.filter((entry) => entry.id !== 'dragon'),
      { id: 'hydraBody', count: 1 },
      { id: 'hydraHead', count: HYDRA_HEAD_COUNT },
    ];
  }

  return {
    ...base,
    monsters,
    items: {
      ...base.items,
      gold: hasShopLater(difficulty, floor) ? base.items.gold : 0,
      potion: adjustedPotionCount(base.items.potion, difficulty),
      scroll: DIFFICULTIES[difficulty].boardScrolls === 'none' ? 0 : base.items.scroll,
    },
  };
}
