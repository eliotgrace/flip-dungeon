import { MONSTERS } from '../config';
import { monsterLegend } from '../game/board';
import type { GameState, Tile } from '../game/types';
import { FLAG_SPRITE, ITEM_NAMES, MONSTER_SPRITES, spriteFor } from './sprites';

const TILE_GAP = 4;
const BOARD_PADDING = 4;
const MAX_TILE_SIZE = 72;
const MIN_TILE_SIZE = 24;

export interface GameViewHandlers {
  onToggleFlagMode: () => void;
  onNewRun: () => void;
  onDismissHint: () => void;
}

function describeTile(tile: Tile, row: number, column: number): string {
  const content = tile.content;

  if (!tile.revealed) {
    return tile.flagged
      ? `Flagged tile, row ${row} column ${column}`
      : `Hidden tile, row ${row} column ${column}`;
  }

  switch (content.kind) {
    case 'monster':
      return `${MONSTERS[content.monster].name}, power ${content.power}${
        content.alive ? '' : ', defeated'
      }`;
    case 'item': {
      const name = ITEM_NAMES[content.item];
      const amount = content.amount === undefined ? '' : ` (${content.amount})`;
      return `${name}${amount}${content.collected ? ', collected' : ''}`;
    }
    case 'stairs':
      return 'Stairs down';
    case 'empty':
      return tile.adjacentPower > 0
        ? `Empty tile, ${tile.adjacentPower} adjacent power`
        : 'Empty tile';
  }
}

function powerMarkup(tile: Tile): string {
  if (tile.adjacentPower <= 0) return '';
  return `<span class="power n${Math.min(tile.adjacentPower, 6)}">${tile.adjacentPower}</span>`;
}

export class GameView {
  readonly board: HTMLElement;
  private readonly boardWrap: HTMLElement;
  private readonly legendEl: HTMLElement;
  private readonly hintEl: HTMLElement;
  private readonly messageEl: HTMLElement;
  private readonly floorEl: HTMLElement;
  private readonly seedEl: HTMLElement;
  private readonly flagButton: HTMLButtonElement;
  private buttons: HTMLButtonElement[] = [];
  private cols = 0;
  private rows = 0;

  constructor(root: HTMLElement, handlers: GameViewHandlers) {
    root.innerHTML = `
      <div class="game">
        <header class="topbar">
          <div class="brand"><span aria-hidden="true">⚔️</span><span>Flip Dungeon</span></div>
          <div class="topbar-meta">
            <span class="chip">Floor <span data-floor>1</span></span>
            <span class="seed" title="Run seed">#<span data-seed></span></span>
          </div>
        </header>
        <div class="legend" data-legend role="list" aria-label="Monsters on this floor" hidden></div>
        <div class="hint" data-hint hidden>
          <p class="hint-text">
            Numbers show the total power of nearby monsters. Rats = 1, Bats = 2…
          </p>
          <button type="button" class="hint-close" data-hint-close aria-label="Dismiss hint">
            ×
          </button>
        </div>
        <p class="message" data-message aria-live="polite"></p>
        <div class="board-wrap" data-board-wrap>
          <div class="board" data-board role="group" aria-label="Dungeon board"></div>
        </div>
        <footer class="bottombar">
          <button type="button" class="btn" data-flag-mode aria-pressed="false">🚩 Flag mode</button>
          <button type="button" class="btn" data-new-run>New board</button>
        </footer>
      </div>
    `;

    this.board = root.querySelector<HTMLElement>('[data-board]')!;
    this.boardWrap = root.querySelector<HTMLElement>('[data-board-wrap]')!;
    this.legendEl = root.querySelector<HTMLElement>('[data-legend]')!;
    this.hintEl = root.querySelector<HTMLElement>('[data-hint]')!;
    this.messageEl = root.querySelector<HTMLElement>('[data-message]')!;
    this.floorEl = root.querySelector<HTMLElement>('[data-floor]')!;
    this.seedEl = root.querySelector<HTMLElement>('[data-seed]')!;
    this.flagButton = root.querySelector<HTMLButtonElement>('[data-flag-mode]')!;
    const newRunButton = root.querySelector<HTMLButtonElement>('[data-new-run]')!;
    const hintCloseButton = root.querySelector<HTMLButtonElement>('[data-hint-close]')!;

    this.flagButton.addEventListener('click', () => handlers.onToggleFlagMode());
    newRunButton.addEventListener('click', () => handlers.onNewRun());
    hintCloseButton.addEventListener('click', () => handlers.onDismissHint());

    const resizeObserver = new ResizeObserver(() => this.fit());
    resizeObserver.observe(this.boardWrap);
    window.addEventListener('resize', () => this.fit());
    window.addEventListener('orientationchange', () => this.fit());
  }

  update(state: GameState, flagMode: boolean): void {
    this.floorEl.textContent = String(state.floor);
    this.seedEl.textContent = state.runSeed.toString(36).toUpperCase();

    this.flagButton.classList.toggle('is-active', flagMode);
    this.flagButton.setAttribute('aria-pressed', String(flagMode));

    this.renderLegend(state);

    if (
      this.cols !== state.width ||
      this.rows !== state.height ||
      this.buttons.length !== state.tiles.length
    ) {
      this.buildBoard(state);
    }

    for (let index = 0; index < state.tiles.length; index += 1) {
      this.paintTile(this.buttons[index]!, state.tiles[index]!, index, state.width);
    }

    this.fit();
  }

  setMessage(text: string): void {
    this.messageEl.textContent = text;
  }

  /**
   * The first-play hint shares the message slot: while it is visible the
   * message line is hidden so the board keeps its size on small screens.
   */
  setHintVisible(visible: boolean): void {
    this.hintEl.hidden = !visible;
    this.messageEl.hidden = visible;
  }

  private renderLegend(state: GameState): void {
    // The floor has no contents until the first tap generates it.
    const entries = state.status === 'awaitingFirstTap' ? [] : monsterLegend(state.tiles);

    if (entries.length === 0) {
      this.legendEl.hidden = true;
      this.legendEl.replaceChildren();
      return;
    }

    const items = entries.map((entry) => {
      const name = MONSTERS[entry.monster].name;
      const label = `${name}, power ${entry.power}, ${entry.remaining} of ${entry.total} undefeated`;

      const item = document.createElement('span');
      item.className = `legend-item${entry.remaining === 0 ? ' is-cleared' : ''}`;
      item.setAttribute('role', 'listitem');
      item.setAttribute('aria-label', label);
      item.title = label;
      item.innerHTML =
        `<span class="legend-emoji" aria-hidden="true">${MONSTER_SPRITES[entry.monster]}</span>` +
        `<span class="legend-count">×${entry.remaining}</span>` +
        `<span class="legend-power">·${entry.power}</span>`;
      return item;
    });

    this.legendEl.replaceChildren(...items);
    this.legendEl.hidden = false;
  }

  private buildBoard(state: GameState): void {
    this.cols = state.width;
    this.rows = state.height;
    this.board.innerHTML = '';
    this.board.style.setProperty('--cols', String(state.width));
    this.buttons = [];

    const fragment = document.createDocumentFragment();
    for (let index = 0; index < state.tiles.length; index += 1) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'tile';
      button.dataset.index = String(index);
      fragment.appendChild(button);
      this.buttons.push(button);
    }

    this.board.appendChild(fragment);
  }

  private paintTile(button: HTMLButtonElement, tile: Tile, index: number, width: number): void {
    const row = Math.floor(index / width) + 1;
    const column = (index % width) + 1;
    const classes = ['tile'];

    if (!tile.revealed) {
      classes.push('tile--hidden');
      if (tile.flagged) {
        classes.push('tile--flagged');
        button.innerHTML = `<span class="flag">${FLAG_SPRITE}</span>`;
      } else {
        button.innerHTML = '';
      }
    } else {
      const content = tile.content;
      classes.push('tile--revealed', `tile--${content.kind}`);

      const sprite = spriteFor(content);
      button.innerHTML = `${sprite ? `<span class="sprite">${sprite}</span>` : ''}${powerMarkup(tile)}`;
    }

    button.className = classes.join(' ');
    button.setAttribute('aria-label', describeTile(tile, row, column));
  }

  /** Sizes tiles to the largest square that fits both dimensions, no scrolling. */
  private fit(): void {
    if (this.cols === 0 || this.rows === 0) return;

    const availableWidth = this.boardWrap.clientWidth - BOARD_PADDING;
    const availableHeight = this.boardWrap.clientHeight - BOARD_PADDING;
    if (availableWidth <= 0 || availableHeight <= 0) return;

    const byWidth = (availableWidth - TILE_GAP * (this.cols - 1)) / this.cols;
    const byHeight = (availableHeight - TILE_GAP * (this.rows - 1)) / this.rows;
    const size = Math.floor(Math.min(byWidth, byHeight, MAX_TILE_SIZE));

    this.board.style.setProperty('--tile-size', `${Math.max(size, MIN_TILE_SIZE)}px`);
    this.board.style.setProperty('--gap', `${TILE_GAP}px`);
  }
}
