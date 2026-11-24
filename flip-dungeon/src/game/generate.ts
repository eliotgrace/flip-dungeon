import {
  CLASSES,
  ITEM_RULES,
  RELICS,
  bossHpFor,
  getFloorConfigForDifficulty,
  monsterPower,
  scaleGold,
  type LootItemId,
} from '../config';
import { computeAdjacentPower, getNeighbours, makeTile } from './board';
import { relicMonsterPowerBonus } from './loadout';
import { mulberry32, randInt, seedForFloor, type Rng } from './rng';
import type { ClassId, Difficulty, RelicId, Tile } from './types';

export interface GeneratedFloor {
  width: number;
  height: number;
  tiles: Tile[];
}

function range(count: number): number[] {
  return Array.from({ length: count }, (_, index) => index);
}

/** Removes and returns a uniformly random entry from `pool`. */
function takeRandom(rng: Rng, pool: number[]): number {
  if (pool.length === 0) throw new Error('Floor generation ran out of free tiles.');
  const pick = Math.floor(rng() * pool.length);
  return pool.splice(pick, 1)[0]!;
}

/**
 * Generates a floor once the player has tapped `startIndex` (§4.3):
 * the start tile is empty and its neighbours are monster-free, monsters and
 * stairs go outside that safe zone, items go on the remaining free tiles and
 * the rest is empty. Fully deterministic for a given (runSeed, floor, start).
 *
 * The returned tiles are all hidden; the caller reveals the start tile.
 */
export function generateFloor(
  runSeed: number,
  floor: number,
  startIndex: number,
  difficulty: Difficulty = 'normal',
  classId: ClassId = 'adventurer',
  relics: readonly RelicId[] = [],
): GeneratedFloor {
  const config = getFloorConfigForDifficulty(difficulty, floor);
  const width = config.cols;
  const height = config.rows;
  const tileCount = width * height;

  if (!Number.isInteger(startIndex) || startIndex < 0 || startIndex >= tileCount) {
    throw new Error(`Start index ${startIndex} is outside the board (0-${tileCount - 1}).`);
  }

  const rng = mulberry32(seedForFloor(runSeed, floor));
  const powerBonus = relicMonsterPowerBonus(relics);
  const classBossHpBonus = CLASSES[classId].bossHpBonus ?? 0;
  const relicBossHpBonus = relics.reduce((sum, id) => sum + (RELICS[id].bossHpBonus ?? 0), 0);
  const tiles = Array.from({ length: tileCount }, () => makeTile());
  const safeZone = new Set<number>([startIndex, ...getNeighbours(startIndex, width, height)]);
  const taken = new Set<number>([startIndex]);

  const monsterCount = config.monsters.reduce((sum, entry) => sum + entry.count, 0);
  const itemCount = Object.values(config.items).reduce((sum, count) => sum + count, 0);
  const required = monsterCount + itemCount + (config.stairs ? 1 : 0);

  if (required > tileCount - 1) {
    throw new Error(`Floor ${floor} needs ${required} tiles but only ${tileCount - 1} are free.`);
  }
  if (monsterCount > tileCount - safeZone.size) {
    throw new Error(
      `Floor ${floor} needs ${monsterCount} monster tiles but only ${tileCount - safeZone.size} are outside the safe zone.`,
    );
  }

  // 3. Monsters, outside the safe zone.
  const monsterPool = range(tileCount).filter((index) => !safeZone.has(index));
  for (const entry of config.monsters) {
    for (let placed = 0; placed < entry.count; placed += 1) {
      const index = takeRandom(rng, monsterPool);
      const baseBossHp = bossHpFor(entry.id, difficulty);
      const bossHp =
        baseBossHp === undefined
          ? undefined
          : baseBossHp + relicBossHpBonus + (entry.id === 'dragon' ? classBossHpBonus : 0);
      tiles[index] = makeTile({
        kind: 'monster',
        monster: entry.id,
        power: monsterPower(entry.id, difficulty) + powerBonus,
        alive: true,
        ...(bossHp === undefined ? {} : { bossHp, bossMaxHp: bossHp }),
      });
      taken.add(index);
    }
  }

  // 4. Stairs, outside the safe zone (so never adjacent to the start tile).
  if (config.stairs) {
    const stairsPool = range(tileCount).filter(
      (index) => !safeZone.has(index) && !taken.has(index),
    );
    const index = takeRandom(rng, stairsPool);
    tiles[index] = makeTile({ kind: 'stairs' });
    taken.add(index);
  }

  // 5. Items, anywhere except the start tile (the safe zone is fair game).
  const itemPool = range(tileCount).filter((index) => !taken.has(index));
  for (const [item, count] of Object.entries(config.items) as [LootItemId, number][]) {
    for (let placed = 0; placed < count; placed += 1) {
      const index = takeRandom(rng, itemPool);
      const amount =
        item === 'gold'
          ? scaleGold(randInt(rng, ITEM_RULES.goldMin, ITEM_RULES.goldMax), difficulty, classId)
          : undefined;
      tiles[index] = makeTile({ kind: 'item', item, amount, collected: false });
    }
  }

  // 6. Everything else stays empty; derive the minesweeper numbers.
  computeAdjacentPower(tiles, width, height);

  return { width, height, tiles };
}
