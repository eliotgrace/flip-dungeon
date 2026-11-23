import { describe, expect, it } from 'vitest';
import { GHOST_CLICK_MS, createOpenGuard, guardGhostClicks } from '../src/ui/clickGuard';

interface FakeEvent extends Event {
  detail: number;
  prevented: boolean;
  stopped: boolean;
}

function fakeEvent(type: string, detail = 1): FakeEvent {
  return {
    type,
    detail,
    prevented: false,
    stopped: false,
    preventDefault() {
      this.prevented = true;
    },
    stopPropagation() {
      this.stopped = true;
    },
  } as FakeEvent;
}

class FakeElement {
  private readonly listeners = new Map<string, (event: Event) => void>();

  addEventListener(type: string, listener: EventListenerOrEventListenerObject): void {
    this.listeners.set(
      type,
      typeof listener === 'function' ? listener : (event) => listener.handleEvent(event),
    );
  }

  dispatch(type: string, event: Event): void {
    this.listeners.get(type)?.(event);
  }
}

function guardElement(clock: () => number): FakeElement {
  const element = new FakeElement();
  guardGhostClicks(element as unknown as HTMLElement, createOpenGuard(clock));
  return element;
}

describe('createOpenGuard', () => {
  it('rejects events inside the 400ms opening window and allows later ones', () => {
    let now = 1_000;
    const guard = createOpenGuard(() => now);

    expect(GHOST_CLICK_MS).toBe(400);
    expect(guard.isGhost()).toBe(true);
    now = 1_399;
    expect(guard.isGhost()).toBe(true);
    now = 1_400;
    expect(guard.isGhost()).toBe(false);
  });
});

describe('guardGhostClicks', () => {
  it('ignores the click that follows the pointerup which opened an overlay', () => {
    let now = 10_000;
    const element = guardElement(() => now);

    const ghost = fakeEvent('click');
    element.dispatch('click', ghost);
    expect(ghost.prevented).toBe(true);
    expect(ghost.stopped).toBe(true);

    now += GHOST_CLICK_MS - 1;
    const stillGhost = fakeEvent('click');
    element.dispatch('click', stillGhost);
    expect(stillGhost.prevented).toBe(true);

    now += 1;
    const realClick = fakeEvent('click');
    element.dispatch('click', realClick);
    expect(realClick.prevented).toBe(false);
    expect(realClick.stopped).toBe(false);
  });

  it('also ignores a pointerdown during the opening window', () => {
    const now = 20_000;
    const element = guardElement(() => now);

    const ghostDown = fakeEvent('pointerdown', 0);
    element.dispatch('pointerdown', ghostDown);
    expect(ghostDown.prevented).toBe(true);
    expect(ghostDown.stopped).toBe(true);
  });

  it('allows keyboard-generated activation immediately', () => {
    const element = guardElement(() => 30_000);
    const keyboardClick = fakeEvent('click', 0);

    element.dispatch('click', keyboardClick);

    expect(keyboardClick.prevented).toBe(false);
    expect(keyboardClick.stopped).toBe(false);
  });
});
