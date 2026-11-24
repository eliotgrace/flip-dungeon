import {
  CLASSES,
  ITEM_RULES,
  RELICS,
  SHOP,
  levelUpHeal,
  scaledShopPrice,
  shieldMaxFor,
  scrollCarryCap,
} from '../config';
import type { ClassId, Difficulty, Player, RelicId } from './types';

export function hasRelic(relics: readonly RelicId[], id: RelicId): boolean {
  return relics.includes(id);
}

/** Cursed Idol's power bonus. */
export function relicPowerBonusFor(relics: readonly RelicId[], _basePower: number): number {
  return hasRelic(relics, 'cursedIdol') ? (RELICS.cursedIdol.monsterPowerBonus ?? 0) : 0;
}

export function shieldCapFor(classId: ClassId): number {
  return shieldMaxFor(classId);
}

export function scrollCapFor(difficulty: Difficulty, relics: readonly RelicId[]): number {
  return scrollCarryCap(difficulty, relics);
}

/** Board and shop potions share this heal amount. */
export function potionHealFor(classId: ClassId, relics: readonly RelicId[]): number {
  const multiplier = CLASSES[classId].potionHealMultiplier ?? 1;
  const bonus = hasRelic(relics, 'alchemistsFlask')
    ? (RELICS.alchemistsFlask.potionHealBonus ?? 0)
    : 0;
  return Math.ceil(ITEM_RULES.potionHeal * multiplier + bonus);
}

/** Adds the class/relic surcharges after the difficulty price multiplier. */
export function shopPotionPriceFor(
  difficulty: Difficulty,
  classId: ClassId,
  relics: readonly RelicId[],
): number {
  const classBonus = CLASSES[classId].shopPotionPriceBonus ?? 0;
  const relicBonus = hasRelic(relics, 'alchemistsFlask')
    ? (RELICS.alchemistsFlask.shopPotionPriceBonus ?? 0)
    : 0;
  return Math.max(1, scaledShopPrice(SHOP.potionPrice, difficulty) + classBonus + relicBonus);
}

/** Scholar's Quill and the Cleric's penalty multiply; round once per XP gain. */
export function xpMultiplierFor(classId: ClassId, relics: readonly RelicId[]): number {
  const classMultiplier = CLASSES[classId].xpMultiplier ?? 1;
  const relicMultiplier = hasRelic(relics, 'scholarsQuill')
    ? (RELICS.scholarsQuill.xpMultiplier ?? 1)
    : 1;
  return classMultiplier * relicMultiplier;
}

export function levelUpHealFor(difficulty: Difficulty, classId: ClassId): number {
  return levelUpHeal(difficulty) + (CLASSES[classId].levelUpHealBonus ?? 0);
}

/** XP actually awarded after class/relic multipliers, before the level check. */
export function xpGainFor(amount: number, classId: ClassId, relics: readonly RelicId[]): number {
  return Math.max(0, Math.round(amount * xpMultiplierFor(classId, relics)));
}

/** Boss damage per exchange: level, Glass Sword, then Berserker's missing HP. */
export function bossDamageFor(state: {
  player: Pick<Player, 'level' | 'hp' | 'maxHp'>;
  relics: readonly RelicId[];
}): number {
  let damage = state.player.level;
  if (hasRelic(state.relics, 'glassSword')) {
    damage += RELICS.glassSword.bossDamage ?? 0;
  }
  if (hasRelic(state.relics, 'berserkersTotem')) {
    const divisor = RELICS.berserkersTotem.bossDamagePerMissingHp ?? 1;
    damage += Math.floor(Math.max(0, state.player.maxHp - state.player.hp) / divisor);
  }
  return damage;
}

/** Applies a relic chosen mid-run. The caller has already added it to `relics`. */
export function applyRelicNow(
  player: Player,
  relicId: RelicId,
  difficulty: Difficulty,
  relics: readonly RelicId[],
): Player {
  const definition = RELICS[relicId];
  const next = { ...player };

  if (definition.maxHpDelta !== undefined) {
    next.maxHp = Math.max(1, next.maxHp + definition.maxHpDelta);
    next.hp = Math.min(next.hp, next.maxHp);
  }
  if (definition.scrollsOnAcquire !== undefined) {
    next.scrolls = Math.min(
      scrollCapFor(difficulty, relics),
      next.scrolls + definition.scrollsOnAcquire,
    );
  }

  return next;
}

/** Starting relics (used by the sim and tests); applies each one in order. */
export function applyStartingRelics(
  player: Player,
  relics: readonly RelicId[],
  difficulty: Difficulty,
): Player {
  let next = { ...player };
  for (const relicId of relics) {
    next = applyRelicNow(next, relicId, difficulty, relics);
  }
  return next;
}

/** Iron Skin + Miser's Pouch, added once when a floor is created. */
export function floorStartShield(
  player: Pick<Player, 'gold'>,
  relics: readonly RelicId[],
  floor: number,
  classId: ClassId = 'adventurer',
): number {
  let gained = CLASSES[classId].floorShield ?? 0;
  if (hasRelic(relics, 'ironSkin')) {
    const every = RELICS.ironSkin.floorShieldEvery ?? 1;
    if (floor % every === 0) gained += RELICS.ironSkin.floorShield ?? 0;
  }
  if (hasRelic(relics, 'misersPouch')) {
    const divisor = RELICS.misersPouch.shieldFromGoldDivisor ?? 1;
    gained += Math.floor(Math.max(0, player.gold) / divisor);
  }
  return gained;
}
