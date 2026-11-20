import { describe, expect, it } from 'vitest';
import { PLAYER_START, SAVE_VERSION, getFloorConfig } from '../src/config';
import { createRun, reveal, toggleFlag } from '../src/game/actions';
import { getNeighbours } from '../src/game/board';

describe('createRun', () => {
  it('starts on floor 1 with a blank, hidden board awaiting the first tap', () => {
    const state = createRun(1234);
    const profile = getFloorConfig(1);

    expect(state.version).toBe(SAVE_VERSION);
    expect(state.runSeed).toBe(1234);
    expect(state.floor).toBe(1);
    expect(state.status).toBe('awaitingFirstTap');
    expect(state.width).toBe(profile.cols);
    expect(state.height).toBe(profile.rows);
    expect(state.tiles).toHaveLength(profile.cols * profile.rows);
    expect(state.tiles.every((tile) => !tile.revealed && !tile.flagged)).toBe(true);
    expect(state.player).toEqual({ ...PLAYER_START });
    expect(state.stats).toEqual({ monstersSlain: 0, goldEarned: 0, tilesRevealed: 0 });
  });
});

describe('reveal', () => {
  it('generates the board around the first tap and always cascades safely', () => {
    for (const runSeed of [1, 42, 2024, 987654321]) {
      for (const start of [0, 5, 24, 43]) {
        const { state, events } = reveal(createRun(runSeed), start);

        expect(state.status).toBe('playing');
        expect(state.tiles).toHaveLength(state.width * state.height);

        const startTile = state.tiles[start]!;
        expect(startTile.revealed).toBe(true);
        expect(startTile.flagged).toBe(false);
        expect(startTile.content.kind).toBe('empty');
        expect(startTile.adjacentPower).toBe(0);

        for (const neighbour of getNeighbours(start, state.width, state.height)) {
          expect(state.tiles[neighbour]!.content.kind).not.toBe('monster');
        }

        const event = events[0];
        expect(event?.type).toBe('revealed');
        if (event?.type !== 'revealed') continue;

        expect(event.indices[0]).toBe(start);
        expect(event.indices.length).toBeGreaterThan(1); // the safe zone always opens up
        expect(new Set(event.indices).size).toBe(event.indices.length); // no duplicates
        expect(event.indices.every((index) => state.tiles[index]!.revealed)).toBe(true);
        expect(event.indices.every((index) => state.tiles[index]!.content.kind !== 'monster')).toBe(
          true,
        );
        expect(state.tiles.filter((tile) => tile.revealed)).toHaveLength(event.indices.length);
      }
    }
  });

  it('is reproducible: same seed plus same first tap, same board', () => {
    const a = reveal(createRun(555), 24);
    const b = reveal(createRun(555), 24);

    expect(a.state.tiles).toEqual(b.state.tiles);
    expect(a.events).toEqual(b.events);

    const other = reveal(createRun(556), 24);
    expect(other.state.tiles).not.toEqual(a.state.tiles);
  });

  it('counts revealed tiles in the run stats', () => {
    const { state, events } = reveal(createRun(8), 19);
    const event = events[0];

    expect(event?.type).toBe('revealed');
    const count = event?.type === 'revealed' ? event.indices.length : 0;
    expect(state.stats.tilesRevealed).toBe(count);
  });

  it('does not mutate the state it is given', () => {
    const before = createRun(31);
    const snapshot = structuredClone(before);

    reveal(before, 24);

    expect(before).toEqual(snapshot);
  });

  it('ignores taps on already revealed tiles', () => {
    const { state } = reveal(createRun(3), 20);
    const again = reveal(state, 20);

    expect(again.state).toBe(state);
    expect(again.events).toHaveLength(0);
  });

  it('reveals a monster on a direct tap without combat (milestone 1)', () => {
    const first = reveal(createRun(11), 24).state;
    const monsterIndex = first.tiles.findIndex(
      (tile) => tile.content.kind === 'monster' && !tile.revealed,
    );
    expect(monsterIndex).toBeGreaterThanOrEqual(0);

    const before = first.player;
    const { state } = reveal(first, monsterIndex);

    expect(state.tiles[monsterIndex]!.revealed).toBe(true);
    expect(state.tiles[monsterIndex]!.content).toMatchObject({ kind: 'monster', alive: true });
    expect(state.player).toEqual(before);
    expect(state.status).toBe('playing');
  });

  it('ignores out-of-range indices and non-playable states', () => {
    const run = createRun(5);
    expect(reveal(run, -1).state).toBe(run);
    expect(reveal(run, 9999).state).toBe(run);

    const dead = { ...run, status: 'dead' as const };
    expect(reveal(dead, 0).state).toBe(dead);
  });
});

describe('toggleFlag', () => {
  it('toggles a flag on hidden tiles but never on revealed ones', () => {
    const run = createRun(77);

    const flagged = toggleFlag(run, 10).state;
    expect(flagged.tiles[10]!.flagged).toBe(true);

    const unflagged = toggleFlag(flagged, 10).state;
    expect(unflagged.tiles[10]!.flagged).toBe(false);

    const { state } = reveal(run, 20);
    expect(toggleFlag(state, 20).state).toBe(state);
  });

  it('protects flagged tiles from taps, including the first tap', () => {
    const run = toggleFlag(createRun(1), 15).state;

    const { state, events } = reveal(run, 15);

    expect(state).toBe(run);
    expect(state.status).toBe('awaitingFirstTap');
    expect(state.tiles[15]!.revealed).toBe(false);
    expect(events).toHaveLength(0);
  });

  it('keeps flags placed before the board is generated', () => {
    const run = toggleFlag(createRun(1234), 10).state;
    const { state } = reveal(run, 24);

    expect(state.tiles[10]!.flagged).toBe(true);
    expect(state.tiles[10]!.revealed).toBe(false);
  });

  it('prevents a cascade from revealing a flagged neighbour', () => {
    // 21 is the first tap; 20 is one of its neighbours.
    const run = toggleFlag(createRun(9), 20).state;
    const { state } = reveal(run, 21);

    expect(state.tiles[20]!.flagged).toBe(true);
    expect(state.tiles[20]!.revealed).toBe(false);
    expect(state.tiles[21]!.revealed).toBe(true);
  });

  it('ignores out-of-range indices', () => {
    const run = createRun(6);
    expect(toggleFlag(run, -2).state).toBe(run);
    expect(toggleFlag(run, 500).state).toBe(run);
  });
});
