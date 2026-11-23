import type { MotionSetting } from '../storage';

export type EffectiveMotion = 'reduce' | 'full';

/** Resolve the stored setting against the OS preference. */
export function resolveMotion(
  setting: MotionSetting,
  systemPrefersReduced: boolean,
): EffectiveMotion {
  if (setting === 'reduce') return 'reduce';
  if (setting === 'full') return 'full';
  return systemPrefersReduced ? 'reduce' : 'full';
}

export function systemPrefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * Apply the effective motion preference to the document. CSS keys animations
 * off `data-motion`, so a stored override can beat the OS preference.
 */
export function applyMotionPreference(setting: MotionSetting): EffectiveMotion {
  const effective = resolveMotion(setting, systemPrefersReducedMotion());
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.motion = effective;
  }
  return effective;
}

/** Subscribe to OS preference changes; returns an unsubscribe function. */
export function watchSystemMotion(callback: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return () => {};
  }

  const query = window.matchMedia('(prefers-reduced-motion: reduce)');
  const listener = (): void => callback();
  query.addEventListener?.('change', listener);
  return () => query.removeEventListener?.('change', listener);
}
