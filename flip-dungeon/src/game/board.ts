import { monsterPower } from '../config';
import { relicPowerBonusFor } from './loadout';
import type { Difficulty, MonsterId, RelicId, Tile, TileContent } from './types';

export function makeTile(content: TileContent = { kind: 'empty' }): Tile {
  return { content, revealed: false, mark: null, adjacentPower: 0 };
}

export function blankTiles(count: number): Tile[] {
  return Array.from({ length: count }, () => makeTile());
}

/** Deep-enough copy: tile objects and their content are never shared. */
export function cloneTiles(tiles: readonly Tile[]): Tile[] {
  return tiles.map((tile) => ({ ...tile, content: { ...tile.content } }));
}

/** Indices of the up-to-8 orthogonal/diagonal neighbours of `index`. */
export function getNeighbours(index: number, width: number, height: number): number[] {
  const x = index % width;
  const y = Math.floor(index / width);
  const neighbours: number[] = [];

  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      if (dx === 0 && dy === 0) continue;
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
      neighbours.push(ny * width + nx);
    }
  }

  return neighbours;
}

/** All in-bounds indices within `radius` of `index`, including the tile itself. */
export function getArea(index: number, width: number, height: number, radius: number): number[] {
  const x = index % width;
  const y = Math.floor(index / width);
  const area: number[] = [];

  for (let dy = -radius; dy <= radius; dy += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
      area.push(ny * width + nx);
    }
  }

  return area;
}

/**
 * Fills in `adjacentPower` for every tile: the total power of monsters in its 8
 * neighbours. Computed once at generation and never updated (§2.1).
 * Mutates the given tiles (callers pass their own working copy).
 */
export function computeAdjacentPower(tiles: Tile[], width: number, height: number): void {
  for (let index = 0; index < tiles.length; index += 1) {
    let total = 0;
    for (const neighbourIndex of getNeighbours(index, width, height)) {
      const content = tiles[neighbourIndex]!.content;
      if (content.kind === 'monster') total += content.power;
    }
    tiles[index]!.adjacentPower = total;
  }
}

/**
 * Flood-fills out from a revealed empty tile whose adjacent power is 0 (§2.2).
 * Reveals hidden, unmarked neighbours; only continues through further empty
 * zero-power tiles. Never reveals monsters. Mutates the given tiles and returns
 * the newly revealed indices (excluding `from`, which must already be revealed).
 */ export function cascadeReveal(
  tiles: Tile[],
  width: number,
  height: number,
  from: number,
): number[] {
  const revealed: number[] = [];
  const queue: number[] = [from];

  while (queue.length > 0) {
    const index = queue.shift()!;
    const tile = tiles[index]!;
    if (!tile.revealed || tile.content.kind !== 'empty' || tile.adjacentPower !== 0) continue;

    for (const neighbourIndex of getNeighbours(index, width, height)) {
      const neighbour = tiles[neighbourIndex]!;
      if (neighbour.revealed || neighbour.mark !== null) continue;
      if (neighbour.content.kind === 'monster') continue;

      neighbour.revealed = true;
      revealed.push(neighbourIndex);

      if (neighbour.content.kind === 'empty' && neighbour.adjacentPower === 0) {
        queue.push(neighbourIndex);
      }
    }
  }

  return revealed;
}

/** Living Hydra heads. The body cannot be fought while this is above zero. */
export function hydraHeadsAlive(tiles: readonly Tile[]): number {
  return tiles.filter(
    (tile) =>
      tile.content.kind === 'monster' && tile.content.monster === 'hydraHead' && tile.content.alive,
  ).length;
}

/**
 * Current power for marks and assist maths. Hydra heads grow after each head
 * dies; use the living head's current power, or the last known power if the
 * heads are all dead.
 */
export function currentMonsterPower(
  tiles: readonly Tile[],
  monster: MonsterId,
  difficulty: Difficulty,
  powerBonus = 0,
): number {
  if (monster !== 'hydraHead') return monsterPower(monster, difficulty) + powerBonus;

  const heads = tiles.filter(
    (tile) => tile.content.kind === 'monster' && tile.content.monster === 'hydraHead',
  );
  const first = heads.find((tile) => tile.content.kind === 'monster');
  const base =
    first?.content.kind === 'monster'
      ? first.content.power
      : monsterPower(monster, difficulty) + powerBonus;
  const dead = heads.filter(
    (tile) => tile.content.kind === 'monster' && !tile.content.alive,
  ).length;
  const cap = base + Math.max(0, heads.length - 1);
  return Math.min(base + dead, cap);
}

export interface MonsterLegendEntry {
  monster: MonsterId;
  power: number;
  /** Every monster of this type on the floor, defeated or not. */
  total: number;
  /** Monsters of this type that are still alive. */
  remaining: number;
  /** Hidden tiles marked with this monster type. */
  marked: number;
}

/**
 * Summarises the monsters present on the floor for the HUD legend: one entry
 * per type, with how many are still undefeated and how many hidden tiles are
 * marked as that type. Types whose monsters are all defeated stay in the list
 * with `remaining: 0`. Sorted weakest first.
 */
export function monsterLegend(tiles: readonly Tile[]): MonsterLegendEntry[] {
  const byType = new Map<MonsterId, MonsterLegendEntry>();

  for (const tile of tiles) {
    const content = tile.content;
    if (content.kind !== 'monster') continue;

    const entry = byType.get(content.monster);
    if (entry) {
      entry.total += 1;
      if (content.alive) entry.remaining += 1;
    } else {
      byType.set(content.monster, {
        monster: content.monster,
        power: content.power,
        total: 1,
        remaining: content.alive ? 1 : 0,
        marked: 0,
      });
    }
  }

  const headEntry = byType.get('hydraHead');
  if (headEntry) {
    const heads = tiles.filter(
      (tile) => tile.content.kind === 'monster' && tile.content.monster === 'hydraHead',
    );
    const dead = heads.filter(
      (tile) => tile.content.kind === 'monster' && !tile.content.alive,
    ).length;
    headEntry.power = Math.min(headEntry.power + dead, headEntry.power + heads.length - 1);
  }

  for (const tile of tiles) {
    if (tile.revealed || tile.mark === null || tile.mark === 'unknown') continue;
    const entry = byType.get(tile.mark);
    if (entry) entry.marked += 1;
  }

  return [...byType.values()].sort((a, b) => a.power - b.power);
}

/**
 * Remaining monster power around a revealed tile (§2.10 assist):
 * adjacent power minus adjacent revealed monsters (alive or defeated) and
 * adjacent monster marks. Negative when a mark is wrong.
 */
export function remainingPower(
  tiles: readonly Tile[],
  index: number,
  width: number,
  height: number,
  difficulty: Difficulty = 'normal',
  relics: readonly RelicId[] = [],
): number {
  const tile = tiles[index]!;
  let value = tile.adjacentPower;

  for (const neighbourIndex of getNeighbours(index, width, height)) {
    const neighbour = tiles[neighbourIndex]!;
    if (neighbour.revealed && neighbour.content.kind === 'monster') {
      value -= neighbour.content.power;
    } else if (!neighbour.revealed && neighbour.mark !== null && neighbour.mark !== 'unknown') {
      const base = monsterPower(neighbour.mark, difficulty);
      value -= currentMonsterPower(
        tiles,
        neighbour.mark,
        difficulty,
        relicPowerBonusFor(relics, base),
      );
    }
  }

  return value;
}
