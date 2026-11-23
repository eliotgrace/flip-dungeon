import type { MonsterId, TileMark } from '../game/types';
import { createOpenGuard, guardGhostClicks } from './clickGuard';

export interface MarkPickerMonster {
  monster: MonsterId;
  power: number;
  sprite: string;
  name: string;
}

export interface MarkPickerOptions {
  anchor: HTMLElement;
  current: TileMark | null;
  monsters: MarkPickerMonster[];
  onSelect: (mark: TileMark | null) => void;
}

/**
 * Small anchored popover for choosing a tile mark. One button per monster type
 * on the floor, plus unknown and clear. Positioned so it stays fully on screen.
 */
export function openMarkPicker(options: MarkPickerOptions): void {
  const backdrop = document.createElement('div');
  backdrop.className = 'mark-backdrop';
  backdrop.setAttribute('aria-hidden', 'true');

  const picker = document.createElement('div');
  picker.className = 'mark-picker';
  picker.setAttribute('role', 'dialog');
  picker.setAttribute('aria-label', 'Mark tile');

  const grid = document.createElement('div');
  grid.className = 'mark-options';

  let currentButton: HTMLButtonElement | null = null;

  const addOption = (mark: TileMark | null, inner: string, label: string): void => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'mark-option';
    button.setAttribute('aria-label', label);
    button.innerHTML = inner;

    const isCurrent = options.current === mark;
    if (isCurrent) {
      button.classList.add('is-current');
      button.setAttribute('aria-pressed', 'true');
      currentButton = button;
    } else {
      button.setAttribute('aria-pressed', 'false');
    }

    button.addEventListener('click', (event) => {
      // A right-click release must never select an option; only left clicks
      // (or keyboard activation, button 0) apply a mark.
      if (event instanceof MouseEvent && event.button !== 0) return;
      close();
      options.onSelect(mark);
    });
    grid.appendChild(button);
  };

  addOption('unknown', '<span class="mark-option-emoji">🚩</span>', 'Mark as unknown');
  for (const monster of options.monsters) {
    addOption(
      monster.monster,
      `<span class="mark-option-emoji">${monster.sprite}</span><span class="mark-option-power">${monster.power}</span>`,
      `Mark as ${monster.name}, power ${monster.power}`,
    );
  }
  addOption(null, '<span class="mark-option-emoji">✕</span>', 'Clear mark');

  picker.appendChild(grid);
  const guard = createOpenGuard();
  guardGhostClicks(backdrop, guard);
  guardGhostClicks(picker, guard);
  document.body.append(backdrop, picker);

  // Measure after mounting, then clamp to the viewport around the tile.
  picker.style.visibility = 'hidden';
  const anchorRect = options.anchor.getBoundingClientRect();
  const width = picker.offsetWidth;
  const height = picker.offsetHeight;
  const margin = 8;

  let left = anchorRect.left + anchorRect.width / 2 - width / 2;
  left = Math.min(Math.max(margin, left), window.innerWidth - width - margin);

  let top = anchorRect.top - height - margin;
  if (top < margin) top = anchorRect.bottom + margin;
  top = Math.min(Math.max(margin, top), window.innerHeight - height - margin);

  picker.style.left = `${left}px`;
  picker.style.top = `${top}px`;
  picker.style.visibility = '';

  (currentButton ?? grid.querySelector<HTMLButtonElement>('.mark-option'))?.focus();

  function close(): void {
    document.removeEventListener('keydown', onKeyDown, true);
    backdrop.remove();
    picker.remove();
  }

  function onKeyDown(event: KeyboardEvent): void {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    close();
    options.anchor.focus();
  }

  backdrop.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    close();
  });
  document.addEventListener('keydown', onKeyDown, true);
}
