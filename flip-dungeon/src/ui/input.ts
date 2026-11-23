import type { TileMark } from '../game/types';

const LONG_PRESS_MS = 400;
const MOVE_CANCEL_PX = 10;

export interface BoardInputHandlers {
  isFlagMode: () => boolean;
  onReveal: (index: number) => void;
  /** Open the mark picker for a tile (long-press, right-click, flag mode). */
  onMark: (index: number) => void;
  onMarkValue: (index: number, mark: TileMark | null) => void;
  onMarkPower: (index: number, power: number) => void;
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
 * left click / tap reveals; right click, touch long-press and flag-mode taps
 * open the mark picker. Keyboard shortcuts mark the hovered/focused tile.
 */
export function attachBoardInput(board: HTMLElement, handlers: BoardInputHandlers): () => void {
  let press: Press | null = null;
  let hovered: number | null = null;
  let focused: number | null = null;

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
      handlers.onMark(index);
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
        handlers.onMark(current.index);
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
    if (event.button !== 0) return;
    if (!press || event.pointerId !== press.pointerId) return;

    const finished = press;
    clearPress();

    if (finished.longPressed) return;
    if (handlers.isFlagMode()) handlers.onMark(finished.index);
    else handlers.onReveal(finished.index);
  };

  const onContextMenu = (event: MouseEvent): void => {
    if (tileFromEvent(event)) event.preventDefault();
  };

  const onPointerOver = (event: PointerEvent): void => {
    if (event.pointerType === 'touch') return;
    const button = tileFromEvent(event);
    hovered = button ? Number(button.dataset.index) : null;
  };

  const onFocusIn = (event: FocusEvent): void => {
    const button = tileFromEvent(event);
    focused = button ? Number(button.dataset.index) : null;
  };

  const onFocusOut = (event: FocusEvent): void => {
    const next = event.relatedTarget;
    if (!(next instanceof Node) || !board.contains(next)) focused = null;
  };

  const onPointerLeave = (): void => {
    hovered = null;
  };

  const onBoardKeyDown = (event: KeyboardEvent): void => {
    const button = tileFromEvent(event);
    if (!button) return;
    const index = Number(button.dataset.index);
    if (!Number.isInteger(index)) return;

    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (handlers.isFlagMode()) handlers.onMark(index);
      else handlers.onReveal(index);
    }
  };

  const onShortcutKeyDown = (event: KeyboardEvent): void => {
    const target = event.target;
    if (
      target instanceof HTMLElement &&
      (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
    ) {
      return;
    }
    if (document.querySelector('.mark-picker, .overlay')) return;

    const index = hovered ?? focused;
    if (index === null) return;

    if (event.key === 'f' || event.key === 'F') {
      event.preventDefault();
      handlers.onMarkValue(index, 'unknown');
      return;
    }
    if (event.key === '0' || event.key === 'Backspace') {
      event.preventDefault();
      handlers.onMarkValue(index, null);
      return;
    }
    if (/^[1-9]$/.test(event.key)) {
      event.preventDefault();
      handlers.onMarkPower(index, Number(event.key));
    }
  };

  board.addEventListener('pointerdown', onPointerDown);
  board.addEventListener('pointerover', onPointerOver);
  board.addEventListener('pointerleave', onPointerLeave);
  board.addEventListener('focusin', onFocusIn);
  board.addEventListener('focusout', onFocusOut);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', clearPress);
  board.addEventListener('contextmenu', onContextMenu);
  board.addEventListener('keydown', onBoardKeyDown);
  document.addEventListener('keydown', onShortcutKeyDown);

  return () => {
    clearPress();
    board.removeEventListener('pointerdown', onPointerDown);
    board.removeEventListener('pointerover', onPointerOver);
    board.removeEventListener('pointerleave', onPointerLeave);
    board.removeEventListener('focusin', onFocusIn);
    board.removeEventListener('focusout', onFocusOut);
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', clearPress);
    board.removeEventListener('contextmenu', onContextMenu);
    board.removeEventListener('keydown', onBoardKeyDown);
    document.removeEventListener('keydown', onShortcutKeyDown);
  };
}
