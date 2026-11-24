import type {
  AchievementId,
  ClassId,
  Difficulty,
  ItemId,
  MonsterId,
  Player,
  RelicId,
} from './game/types';

/** Bump when the persisted shape changes; v5 runs are migrated in storage. */
export const SAVE_VERSION = 6;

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

export function startingPlayer(difficulty: Difficulty, classId: ClassId = 'adventurer'): Player {
  const definition = CLASSES[classId];
  const maxHp = Math.max(1, DIFFICULTIES[difficulty].startingHp + (definition.maxHpDelta ?? 0));
  return {
    ...PLAYER_START,
    hp: maxHp,
    maxHp,
    shield: definition.startingShield ?? 0,
    scrolls: Math.min(
      scrollCarryCap(difficulty),
      PLAYER_START.scrolls + (definition.startingScrolls ?? 0),
    ),
  };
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

export function scrollCarryCap(difficulty: Difficulty, relics: readonly RelicId[] = []): number {
  const bandolier = relics.includes('bandolier') ? (RELICS.bandolier.scrollCapBonus ?? 0) : 0;
  return DIFFICULTIES[difficulty].scrollCap + bandolier;
}

export function shieldMaxFor(classId: ClassId = 'adventurer'): number {
  return ITEM_RULES.shieldMax + (CLASSES[classId].shieldCapBonus ?? 0);
}

export function scaleGold(
  amount: number,
  difficulty: Difficulty,
  classId: ClassId = 'adventurer',
): number {
  const classMultiplier = CLASSES[classId].goldMultiplier ?? 1;
  return Math.round(amount * DIFFICULTIES[difficulty].goldMultiplier * classMultiplier);
}

/** Total cost of every paid relic and class, used by the sim's unlock estimate. */
export function totalUnlockCost(): number {
  const relics = RELIC_ORDER.reduce((sum, id) => sum + RELICS[id].cost, 0);
  const classes = CLASS_ORDER.reduce((sum, id) => sum + CLASSES[id].cost, 0);
  return relics + classes;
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

export interface RelicDefinition {
  id: RelicId;
  name: string;
  icon: string;
  description: string;
  /** Permanent gem cost; 0 means free from the start. */
  cost: number;
  healOnKill?: number;
  goldPerPile?: number;
  floorShield?: number;
  xpMultiplier?: number;
  revealMonsterAtFloorStart?: boolean;
  bossDamage?: number;
  maxHpDelta?: number;
  potionHealBonus?: number;
  shopPotionPriceBonus?: number;
  shieldFromGoldDivisor?: number;
  scrollCapBonus?: number;
  scrollsOnAcquire?: number;
  revealStairs?: boolean;
  noClearBonus?: boolean;
  bossDamagePerMissingHp?: number;
  gemMultiplier?: number;
  monsterPowerBonus?: number;
  /** Trade-off: extra boss HP for the final fight. */
  bossHpBonus?: number;
}

/**
 * Relic definitions. Costs and effects are the only permanent progression
 * numbers; each effect is applied from the loadout rather than baked into a run.
 */
export const RELICS: Record<RelicId, RelicDefinition> = {
  vampireFang: {
    id: 'vampireFang',
    name: 'Vampire Fang',
    icon: '🦷',
    description: 'Heal 1 HP per monster slain; bosses +14 HP',
    cost: 0,
    healOnKill: 1,
    bossHpBonus: 14,
  },
  luckyCoin: {
    id: 'luckyCoin',
    name: 'Lucky Coin',
    icon: '🪙',
    description: '+1 gold from every gold pile; bosses +6 HP',
    cost: 0,
    goldPerPile: 1,
    bossHpBonus: 6,
  },
  ironSkin: {
    id: 'ironSkin',
    name: 'Iron Skin',
    icon: '🛡️',
    description: '+2 shield at the start of each floor; bosses +7 HP',
    cost: 0,
    floorShield: 2,
    bossHpBonus: 7,
  },
  scholarsQuill: {
    id: 'scholarsQuill',
    name: "Scholar's Quill",
    icon: '🪶',
    description: '+25% XP; bosses +5 HP',
    cost: 0,
    xpMultiplier: 1.25,
    bossHpBonus: 5,
  },
  seersMonocle: {
    id: 'seersMonocle',
    name: "Seer's Monocle",
    icon: '🧐',
    description: 'Reveal one random monster each floor; bosses +6 HP',
    cost: 15,
    revealMonsterAtFloorStart: true,
    bossHpBonus: 6,
  },
  glassSword: {
    id: 'glassSword',
    name: 'Glass Sword',
    icon: '🗡️',
    description: '+3 boss damage per exchange, −5 max HP; bosses +12 HP',
    cost: 15,
    bossDamage: 3,
    maxHpDelta: -5,
    bossHpBonus: 12,
  },
  alchemistsFlask: {
    id: 'alchemistsFlask',
    name: "Alchemist's Flask",
    icon: '⚗️',
    description: 'Potions heal +2, cost +1; bosses +7 HP',
    cost: 15,
    potionHealBonus: 2,
    shopPotionPriceBonus: 1,
    bossHpBonus: 7,
  },
  misersPouch: {
    id: 'misersPouch',
    name: "Miser's Pouch",
    icon: '👛',
    description: 'Floor-start shield = gold ÷ 10; bosses +6 HP',
    cost: 15,
    shieldFromGoldDivisor: 10,
    bossHpBonus: 6,
  },
  bandolier: {
    id: 'bandolier',
    name: 'Bandolier',
    icon: '🎒',
    description: 'Scroll cap +1, and +1 scroll now',
    cost: 20,
    scrollCapBonus: 1,
    scrollsOnAcquire: 1,
  },
  treasureMap: {
    id: 'treasureMap',
    name: 'Treasure Map',
    icon: '🗺️',
    description: 'Stairs are revealed on floors 1–9, but no clear bonus',
    cost: 20,
    revealStairs: true,
    noClearBonus: true,
  },
  berserkersTotem: {
    id: 'berserkersTotem',
    name: "Berserker's Totem",
    icon: '🪓',
    description: '+1 boss damage per 5 missing HP; bosses +14 HP',
    cost: 20,
    bossDamagePerMissingHp: 5,
    bossHpBonus: 14,
  },
  cursedIdol: {
    id: 'cursedIdol',
    name: 'Cursed Idol',
    icon: '🗿',
    description: 'Double gems this run, but all monsters +1 power',
    cost: 25,
    gemMultiplier: 2,
    monsterPowerBonus: 1,
  },
};

export const RELIC_ORDER: readonly RelicId[] = [
  'vampireFang',
  'luckyCoin',
  'ironSkin',
  'scholarsQuill',
  'seersMonocle',
  'glassSword',
  'alchemistsFlask',
  'misersPouch',
  'bandolier',
  'treasureMap',
  'berserkersTotem',
  'cursedIdol',
];

/** Free relics are in every player's offer pool from the start. */
export const FREE_RELICS: readonly RelicId[] = RELIC_ORDER.filter((id) => RELICS[id].cost === 0);

/** Relic offers appear after these completed floors. */
export const RELIC_CHOICE_FLOORS: readonly number[] = [3, 6];
export const RELIC_OFFER_COUNT = 3;

export interface ClassDefinition {
  id: ClassId;
  name: string;
  icon: string;
  description: string;
  cost: number;
  startingShield?: number;
  shieldCapBonus?: number;
  shopPotionPriceBonus?: number;
  startingScrolls?: number;
  goldMultiplier?: number;
  maxHpDelta?: number;
  potionHealMultiplier?: number;
  levelUpHealBonus?: number;
  xpMultiplier?: number;
  /** Trade-off: extra boss HP in this class's final fight. */
  bossHpBonus?: number;
}

export const CLASSES: Record<ClassId, ClassDefinition> = {
  adventurer: {
    id: 'adventurer',
    name: 'Adventurer',
    icon: '🧭',
    description: 'No modifiers — the baseline dungeon crawl',
    cost: 0,
  },
  knight: {
    id: 'knight',
    name: 'Knight',
    icon: '🛡️',
    description: 'Shield cap +2',
    cost: 30,
    shieldCapBonus: 2,
  },
  rogue: {
    id: 'rogue',
    name: 'Rogue',
    icon: '🗡️',
    description: '+10% gold',
    cost: 30,
    goldMultiplier: 1.1,
  },
  cleric: {
    id: 'cleric',
    name: 'Cleric',
    icon: '✨',
    description: 'Potions heal +10%; −5% XP',
    cost: 40,
    potionHealMultiplier: 1.1,
    xpMultiplier: 0.95,
  },
};

export const CLASS_ORDER: readonly ClassId[] = ['adventurer', 'knight', 'rogue', 'cleric'];

export interface AchievementDefinition {
  id: AchievementId;
  name: string;
  icon: string;
  description: string;
  reward: number;
}

export const ACHIEVEMENTS: Record<AchievementId, AchievementDefinition> = {
  firstSteps: {
    id: 'firstSteps',
    name: 'First Steps',
    icon: '👣',
    description: 'Reach floor 3',
    reward: 3,
  },
  dragonSlayer: {
    id: 'dragonSlayer',
    name: 'Dragon Slayer',
    icon: '🐉',
    description: 'Win on Normal',
    reward: 10,
  },
  intoTheFire: {
    id: 'intoTheFire',
    name: 'Into the Fire',
    icon: '🔥',
    description: 'Win on Hard',
    reward: 15,
  },
  hydraHunter: {
    id: 'hydraHunter',
    name: 'Hydra Hunter',
    icon: '🐲',
    description: 'Win on Hell',
    reward: 25,
  },
  thrifty: {
    id: 'thrifty',
    name: 'Thrifty',
    icon: '💸',
    description: 'Win without buying Max HP',
    reward: 10,
  },
  cleanSweep: {
    id: 'cleanSweep',
    name: 'Clean Sweep',
    icon: '🧹',
    description: 'Fully clear 3 floors in one run',
    reward: 8,
  },
  lightTouch: {
    id: 'lightTouch',
    name: 'Light Touch',
    icon: '🪶',
    description: 'Complete a floor without fighting',
    reward: 5,
  },
  untouchable: {
    id: 'untouchable',
    name: 'Untouchable',
    icon: '💫',
    description: 'Defeat a boss without dropping below 50% HP',
    reward: 10,
  },
  deepPockets: {
    id: 'deepPockets',
    name: 'Deep Pockets',
    icon: '💰',
    description: 'Hold 100 gold at once',
    reward: 5,
  },
  curator: {
    id: 'curator',
    name: 'Curator',
    icon: '🏛️',
    description: 'Unlock 5 relics',
    reward: 5,
  },
};

export const ACHIEVEMENT_ORDER: readonly AchievementId[] = [
  'firstSteps',
  'dragonSlayer',
  'intoTheFire',
  'hydraHunter',
  'thrifty',
  'cleanSweep',
  'lightTouch',
  'untouchable',
  'deepPockets',
  'curator',
];

/** Persistent gem economy. */
export const GEMS = {
  perFloorCompleted: 1,
  perFloorCleared: 1,
  bossDefeat: 5,
  multipliers: {
    easy: 0.5,
    normal: 1,
    hard: 1.5,
    hell: 2,
  } satisfies Record<Difficulty, number>,
  minimum: 1,
} as const;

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
