const LONG_PRESS_MS = 400;
const MOVE_CANCEL_PX = 10;

export interface BoardInputHandlers {
  isFlagMode: () => boolean;
  onReveal: (index: number) => void;
  onToggleFlag: (index: number) => void;
}

interface Press {
  pointerId: number;
  index: number;
  x: number;
  y: number;
  timer: number | null;
  longPressed: boolean;
}

function vibrate(): void {
  try {
    navigator.vibrate?.(10);
  } catch {
    // Haptics are best-effort (iOS has none).
  }
}

function tileFromEvent(event: Event): HTMLButtonElement | null {
  const target = event.target;
  if (!(target instanceof Element)) return null;
  return target.closest<HTMLButtonElement>('.tile');
}

/**
 * Unified pointer/touch/keyboard input for the board (§8):
 * left click / tap reveals, right click flags, touch long-press flags, and
 * flag mode turns taps into flags. Returns a cleanup function.
 */
export function attachBoardInput(board: HTMLElement, handlers: BoardInputHandlers): () => void {
  let press: Press | null = null;

  const clearPress = (): void => {
    if (!press) return;
    if (press.timer !== null) window.clearTimeout(press.timer);
    press = null;
  };

  const onPointerDown = (event: PointerEvent): void => {
    if (!event.isPrimary) return;

    const button = tileFromEvent(event);
    if (!button) return;
    const index = Number(button.dataset.index);
    if (!Number.isInteger(index)) return;

    if (event.pointerType === 'mouse' && event.button === 2) {
      event.preventDefault();
      handlers.onToggleFlag(index);
      return;
    }

    if (event.button !== 0) return;

    clearPress();
    press = {
      pointerId: event.pointerId,
      index,
      x: event.clientX,
      y: event.clientY,
      timer: null,
      longPressed: false,
    };

    // Long-press is a touch/pen gesture; the desktop uses right-click.
    if (event.pointerType !== 'mouse') {
      const current = press;
      press.timer = window.setTimeout(() => {
        if (press !== current) return;
        current.longPressed = true;
        handlers.onToggleFlag(current.index);
        vibrate();
      }, LONG_PRESS_MS);
    }
  };

  const onPointerMove = (event: PointerEvent): void => {
    if (!press || event.pointerId !== press.pointerId) return;
    const moved = Math.hypot(event.clientX - press.x, event.clientY - press.y);
    // Treat movement as a scroll/gesture: cancel the press entirely.
    if (moved > MOVE_CANCEL_PX) clearPress();
  };

  const onPointerUp = (event: PointerEvent): void => {
    if (!press || event.pointerId !== press.pointerId) return;

    const finished = press;
    clearPress();

    if (finished.longPressed) return;
    if (handlers.isFlagMode()) handlers.onToggleFlag(finished.index);
    else handlers.onReveal(finished.index);
  };

  const onContextMenu = (event: MouseEvent): void => {
    if (tileFromEvent(event)) event.preventDefault();
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    const button = tileFromEvent(event);
    if (!button) return;
    const index = Number(button.dataset.index);
    if (!Number.isInteger(index)) return;

    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (handlers.isFlagMode()) handlers.onToggleFlag(index);
      else handlers.onReveal(index);
    } else if (event.key === 'f' || event.key === 'F') {
      event.preventDefault();
      handlers.onToggleFlag(index);
    }
  };

  board.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', clearPress);
  board.addEventListener('contextmenu', onContextMenu);
  board.addEventListener('keydown', onKeyDown);

  return () => {
    clearPress();
    board.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', clearPress);
    board.removeEventListener('contextmenu', onContextMenu);
    board.removeEventListener('keydown', onKeyDown);
  };
}
