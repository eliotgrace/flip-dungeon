import { describe, expect, it } from 'vitest';
import { mulberry32, randInt, seedForFloor } from '../src/game/rng';

describe('mulberry32', () => {
  it('produces the same sequence for the same seed', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    const sequenceA = Array.from({ length: 20 }, () => a());
    const sequenceB = Array.from({ length: 20 }, () => b());
    expect(sequenceA).toEqual(sequenceB);
  });

  it('returns values in [0, 1)', () => {
    const rng = mulberry32(7);
    for (let i = 0; i < 1000; i += 1) {
      const value = rng();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });

  it('produces different sequences for different seeds', () => {
    const a = mulberry32(1);
    const b = mulberry32(2);
    const sequenceA = Array.from({ length: 10 }, () => a());
    const sequenceB = Array.from({ length: 10 }, () => b());
    expect(sequenceA).not.toEqual(sequenceB);
  });

  it('normalises seeds to unsigned 32-bit integers', () => {
    const negative = mulberry32(-1);
    const wrapped = mulberry32(0xffffffff);
    const sequenceNegative = Array.from({ length: 5 }, () => negative());
    const sequenceWrapped = Array.from({ length: 5 }, () => wrapped());
    expect(sequenceNegative).toEqual(sequenceWrapped);
  });
});

describe('seedForFloor', () => {
  it('derives runSeed + floor', () => {
    expect(seedForFloor(1000, 3)).toBe(1003);
    expect(seedForFloor(0, 1)).toBe(1);
  });

  it('wraps around the 32-bit boundary', () => {
    expect(seedForFloor(0xffffffff, 2)).toBe(1);
  });
});

describe('randInt', () => {
  it('stays within the inclusive range and reaches both ends', () => {
    const rng = mulberry32(99);
    const values = Array.from({ length: 500 }, () => randInt(rng, 3, 5));
    expect(Math.min(...values)).toBe(3);
    expect(Math.max(...values)).toBe(5);
    expect(new Set(values)).toEqual(new Set([3, 4, 5]));
  });

  it('rejects an inverted range', () => {
    expect(() => randInt(mulberry32(1), 5, 4)).toThrow();
  });
});
