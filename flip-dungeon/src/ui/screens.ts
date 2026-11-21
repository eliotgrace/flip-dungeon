import { MONSTERS } from '../config';
import type { GameState } from '../game/types';

export interface ConfirmOptions {
  title: string;
  body?: string;
  confirmLabel: string;
  cancelLabel?: string;
  onConfirm: () => void;
}

function createOverlay(): HTMLDivElement {
  const overlay = document.createElement('div');
  overlay.className = 'overlay';
  document.body.appendChild(overlay);
  return overlay;
}

function createDialog(
  titleId: string,
  titleText: string,
): { dialog: HTMLDivElement; title: HTMLElement } {
  const dialog = document.createElement('div');
  dialog.className = 'dialog';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', titleId);

  const title = document.createElement('h2');
  title.id = titleId;
  title.textContent = titleText;
  dialog.appendChild(title);

  return { dialog, title };
}

function createActions(): HTMLDivElement {
  const actions = document.createElement('div');
  actions.className = 'dialog-actions';
  return actions;
}

function createButton(label: string, primary = false): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = primary ? 'btn btn-primary' : 'btn';
  button.textContent = label;
  return button;
}

/** A small in-page confirmation dialog (used for descending and restarting). */
export function showConfirm(options: ConfirmOptions): void {
  const overlay = createOverlay();
  const { dialog } = createDialog('dialog-title', options.title);

  if (options.body) {
    const body = document.createElement('p');
    body.textContent = options.body;
    dialog.appendChild(body);
  }

  const actions = createActions();
  const cancel = createButton(options.cancelLabel ?? 'Cancel');
  const confirm = createButton(options.confirmLabel, true);
  actions.append(cancel, confirm);
  dialog.appendChild(actions);
  overlay.appendChild(dialog);

  const close = (): void => {
    overlay.remove();
    document.removeEventListener('keydown', onKeyDown);
  };

  function onKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
    }
  }

  cancel.addEventListener('click', close);
  confirm.addEventListener('click', () => {
    close();
    options.onConfirm();
  });
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) close();
  });
  document.addEventListener('keydown', onKeyDown);

  confirm.focus();
}

/** End-of-run summary (§2.9). Stays open until the player starts again. */
export function showGameOver(state: GameState, onRestart: () => void): void {
  const overlay = createOverlay();
  const { dialog } = createDialog('gameover-title', 'You died');

  const cause = document.createElement('p');
  cause.textContent = state.causeOfDeath
    ? `A ${MONSTERS[state.causeOfDeath].name} struck you down on floor ${state.floor}.`
    : `You fell on floor ${state.floor}.`;
  dialog.appendChild(cause);

  const stats = document.createElement('dl');
  stats.className = 'stats';
  const rows: [string, string][] = [
    ['Floor reached', String(state.floor)],
    ['Level', String(state.player.level)],
    ['Gold', String(state.player.gold)],
    ['Monsters slain', String(state.stats.monstersSlain)],
  ];
  for (const [label, value] of rows) {
    const row = document.createElement('div');
    const term = document.createElement('dt');
    term.textContent = label;
    const detail = document.createElement('dd');
    detail.textContent = value;
    row.append(term, detail);
    stats.appendChild(row);
  }
  dialog.appendChild(stats);

  const seedLine = document.createElement('p');
  seedLine.className = 'dialog-seed';
  seedLine.textContent = `Seed #${state.runSeed.toString(36).toUpperCase()}`;
  seedLine.title = `Run seed ${state.runSeed}`;
  dialog.appendChild(seedLine);

  const actions = createActions();
  const restart = createButton('Play again', true);
  restart.addEventListener('click', () => {
    overlay.remove();
    onRestart();
  });
  actions.appendChild(restart);
  dialog.appendChild(actions);
  overlay.appendChild(dialog);

  restart.focus();
}
