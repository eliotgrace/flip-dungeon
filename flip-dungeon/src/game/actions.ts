import { PLAYER_START, SAVE_VERSION, getFloorConfig } from '../config';
import { blankTiles, cascadeReveal, cloneTiles } from './board';
import { generateFloor } from './generate';
import type { GameEvent, GameState, Player, RunStats, Status } from './types';

export interface ActionResult {
  state: GameState;
  events: GameEvent[];
}

const NO_EVENTS: GameEvent[] = [];

function isPlayable(status: Status): boolean {
  return status === 'playing' || status === 'awaitingFirstTap';
}

function isInside(state: GameState, index: number): boolean {
  return Number.isInteger(index) && index >= 0 && index < state.tiles.length;
}

/** A fresh floor. Tiles are blank placeholders until the first tap generates the board. */
export function createFloorState(
  runSeed: number,
  floor: number,
  player: Player,
  stats: RunStats,
): GameState {
  const config = getFloorConfig(floor);

  return {
    version: SAVE_VERSION,
    runSeed,
    floor,
    width: config.cols,
    height: config.rows,
    tiles: blankTiles(config.cols * config.rows),
    player: { ...player },
    status: 'awaitingFirstTap',
    stats: { ...stats },
  };
}

export function createRun(runSeed: number, floor = 1): GameState {
  return createFloorState(
    runSeed,
    floor,
    { ...PLAYER_START },
    {
      monstersSlain: 0,
      goldEarned: 0,
      tilesRevealed: 0,
    },
  );
}

/**
 * Reveals a tile. The first tap of a floor generates the board around that
 * tile, guaranteeing a safe start. Empties with zero adjacent power cascade.
 * Monsters are only revealed here — combat arrives in milestone 2.
 */
export function reveal(state: GameState, index: number): ActionResult {
  if (!isPlayable(state.status) || !isInside(state, index)) {
    return { state, events: NO_EVENTS };
  }

  let working = state;

  if (working.status === 'awaitingFirstTap') {
    // Flags placed before the first tap survive generation, and a flagged
    // tile cannot be the start tile.
    if (working.tiles[index]!.flagged) return { state, events: NO_EVENTS };

    const generated = generateFloor(working.runSeed, working.floor, index);
    const tiles = generated.tiles.map((tile, tileIndex) =>
      working.tiles[tileIndex]?.flagged ? { ...tile, flagged: true } : tile,
    );

    working = {
      ...working,
      width: generated.width,
      height: generated.height,
      tiles,
      status: 'playing',
    };
  }

  const target = working.tiles[index]!;
  if (target.revealed || target.flagged) {
    return { state: working, events: NO_EVENTS };
  }

  const tiles = cloneTiles(working.tiles);
  const tile = tiles[index]!;
  tile.revealed = true;

  const revealedIndices = [index];
  if (tile.content.kind === 'empty' && tile.adjacentPower === 0) {
    revealedIndices.push(...cascadeReveal(tiles, working.width, working.height, index));
  }

  return {
    state: {
      ...working,
      tiles,
      stats: {
        ...working.stats,
        tilesRevealed: working.stats.tilesRevealed + revealedIndices.length,
      },
    },
    events: [{ type: 'revealed', indices: revealedIndices }],
  };
}

/** Toggles a note flag. Revealed tiles cannot be flagged. */
export function toggleFlag(state: GameState, index: number): ActionResult {
  if (!isPlayable(state.status) || !isInside(state, index)) {
    return { state, events: NO_EVENTS };
  }

  const tile = state.tiles[index]!;
  if (tile.revealed) return { state, events: NO_EVENTS };

  const tiles = cloneTiles(state.tiles);
  tiles[index]!.flagged = !tile.flagged;

  return { state: { ...state, tiles }, events: NO_EVENTS };
}
