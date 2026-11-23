import { describe, expect, it } from 'vitest';
import { resolveMotion } from '../src/ui/motion';

describe('resolveMotion', () => {
  it('follows the OS preference when set to system', () => {
    expect(resolveMotion('system', true)).toBe('reduce');
    expect(resolveMotion('system', false)).toBe('full');
  });

  it('lets an explicit setting override the OS preference', () => {
    expect(resolveMotion('reduce', false)).toBe('reduce');
    expect(resolveMotion('full', true)).toBe('full');
  });
});
