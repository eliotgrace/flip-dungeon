/**
 * Mobile browsers emit a compatibility `click` after a tap's pointerup. When
 * the tap opens an overlay, that click can land on the newly mounted overlay
 * (often its transparent backdrop) and close it instantly. Ignore interaction
 * with a freshly opened overlay for a short settling window.
 */
export const GHOST_CLICK_MS = 400;

export type Clock = () => number;

const defaultClock: Clock = () =>
  typeof performance === 'undefined' ? Date.now() : performance.now();

export interface OpenGuard {
  openedAt: number;
  isGhost(at?: number): boolean;
}

export function createOpenGuard(clock: Clock = defaultClock): OpenGuard {
  const openedAt = clock();
  return {
    openedAt,
    isGhost(at = clock()): boolean {
      return at - openedAt < GHOST_CLICK_MS;
    },
  };
}

/**
 * Swallows clicks/pointerdowns during the opening window. Keyboard-generated
 * clicks (`detail === 0`) are allowed immediately, so Enter/Space still work.
 */
export function guardGhostClicks(element: HTMLElement, guard = createOpenGuard()): OpenGuard {
  const swallow = (event: Event): void => {
    if (event.type === 'click' && (event as MouseEvent).detail === 0) return;
    if (!guard.isGhost()) return;
    event.preventDefault();
    event.stopPropagation();
  };

  element.addEventListener('click', swallow, true);
  element.addEventListener('pointerdown', swallow, true);
  return guard;
}
