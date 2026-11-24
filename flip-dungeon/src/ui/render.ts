import { DIFFICULTIES, MONSTERS, RELICS, monsterPower } from '../config';
import { currentMonsterPower, hydraHeadsAlive, monsterLegend, remainingPower } from '../game/board';
import { relicPowerBonusFor } from '../game/loadout';
import { xpForNextLevel } from '../game/progression';
import type { Difficulty, GameState, RelicId, Tile } from '../game/types';
import { FLAG_SPRITE, ITEM_NAMES, MONSTER_SPRITES, spriteFor } from './sprites';

const TILE_GAP = 4;
const BOARD_PADDING = 4;
const MAX_TILE_SIZE = 72;
const MIN_TILE_SIZE = 24;

export interface GameViewHandlers {
  onToggleFlagMode: () => void;
  onScroll: () => void;
  onSettings: () => void;
  onDismissHint: () => void;
}

export interface GameViewMode {
  flagMode: boolean;
  scrollMode: boolean;
  assist: boolean;
}

function describeTile(
  tile: Tile,
  row: number,
  column: number,
  shownPower: number,
  assist: boolean,
  difficulty: Difficulty,
  tiles: readonly Tile[],
  relics: readonly RelicId[],
): string {
  const content = tile.content;

  if (!tile.revealed) {
    if (tile.mark === null) return `Hidden tile, row ${row} column ${column}`;
    if (tile.mark === 'unknown') return 'Hidden tile, flagged';
    const definition = MONSTERS[tile.mark];
    const base = monsterPower(tile.mark, difficulty);
    const power = currentMonsterPower(
      tiles,
      tile.mark,
      difficulty,
      relicPowerBonusFor(relics, base),
    );
    return `Hidden tile, marked as ${definition.name}, power ${power}`;
  }

  const number = assist || shownPower > 0;
  const nearby = number ? `, ${shownPower} ${assist ? 'remaining' : 'nearby'} power` : '';

  switch (content.kind) {
    case 'monster':
      return content.alive
        ? `${MONSTERS[content.monster].name}, power ${content.power}${nearby}`
        : `Defeated ${MONSTERS[content.monster].name.toLowerCase()}${nearby}`;
    case 'item': {
      if (content.collected) return `Empty${nearby}`;
      const name = ITEM_NAMES[content.item];
      const amount = content.amount === undefined ? '' : ` (${content.amount})`;
      return `${name}${amount}${nearby}`;
    }
    case 'stairs':
      return `Stairs down${nearby}`;
    case 'empty':
      return `Empty${nearby}`;
  }
}

function powerMarkup(power: number, assist: boolean): string {
  if (!assist && power <= 0) return '';

  const classes = ['power'];
  if (power > 0) classes.push(`n${Math.min(power, 6)}`);
  if (assist && power === 0) classes.push('assist-zero');
  if (assist && power < 0) classes.push('assist-negative');

  return `<span class="${classes.join(' ')}">${power}</span>`;
}

export type FloatingTarget = 'hp' | 'shield' | 'gold' | 'scroll' | 'level';
export type FlashKind = 'damage' | 'heal' | 'levelup' | 'victory' | 'boss' | 'enrage';
export type MomentKind = 'dragon' | 'hydra' | 'chest';

export class GameView {
  readonly board: HTMLElement;
  private readonly gameEl: HTMLElement;
  private readonly boardWrap: HTMLElement;
  private readonly legendEl: HTMLElement;
  private readonly bossEl: HTMLElement;
  private readonly bossNameEl: HTMLElement;
  private readonly bossStatusEl: HTMLElement;
  private readonly bossHpEl: HTMLElement;
  private readonly bossFill: HTMLElement;
  private readonly hintEl: HTMLElement;
  private readonly messageEl: HTMLElement;
  private readonly floorEl: HTMLElement;
  private readonly difficultyEl: HTMLElement;
  private readonly seedEl: HTMLElement;
  private readonly hpEl: HTMLElement;
  private readonly maxHpEl: HTMLElement;
  private readonly hpFill: HTMLElement;
  private readonly hpGroup: HTMLElement;
  private readonly shieldEl: HTMLElement;
  private readonly shieldGroup: HTMLElement;
  private readonly levelEl: HTMLElement;
  private readonly levelGroup: HTMLElement;
  private readonly xpFill: HTMLElement;
  private readonly goldEl: HTMLElement;
  private readonly goldGroup: HTMLElement;
  private readonly relicEl: HTMLElement;
  private readonly relicTipEl: HTMLElement;
  private readonly flagButton: HTMLButtonElement;
  private readonly scrollButton: HTMLButtonElement;
  private readonly resizeObserver: ResizeObserver;
  private readonly onWindowResize = (): void => this.fit();
  private buttons: HTMLButtonElement[] = [];
  private cols = 0;
  private rows = 0;
  private hintVisible = false;
  private bossVisible = false;
  private relicTipTimer: number | null = null;

  constructor(root: HTMLElement, handlers: GameViewHandlers) {
    root.innerHTML = `
      <div class="game">
        <header class="topbar">
          <div class="brand"><span aria-hidden="true">⚔️</span><span>Flip Dungeon</span></div>
          <div class="topbar-meta">
            <span class="chip chip-difficulty" data-difficulty>Normal</span>
            <span class="chip">Floor <span data-floor>1</span></span>
            <span class="seed" title="Run seed">#<span data-seed></span></span>
          </div>
        </header>
        <div class="hud">
          <div class="hud-group hud-hp" data-hp-group title="Hit points">
            <span class="hud-icon" aria-hidden="true">❤️</span>
            <span class="bar"><span class="bar-fill bar-hp" data-hp-fill></span></span>
            <span class="hud-num"><span data-hp>10</span>/<span data-max-hp>10</span></span>
          </div>
          <div class="hud-group" data-shield-group title="Shield">
            <span class="hud-icon" aria-hidden="true">🛡️</span>
            <span class="hud-num" data-shield>0</span>
          </div>
          <div class="hud-group hud-level" data-level-group title="Level and XP">
            <span class="hud-icon" aria-hidden="true">⭐</span>
            <span class="hud-num" data-level>1</span>
            <span class="bar bar-xp"><span class="bar-fill bar-xp-fill" data-xp-fill></span></span>
          </div>
          <div class="hud-group" data-gold-group title="Gold">
            <span class="hud-icon" aria-hidden="true">💰</span>
            <span class="hud-num" data-gold>0</span>
          </div>
          <div class="hud-group hud-relics" data-relics title="Relics" hidden></div>
        </div>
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
        <div class="boss" data-boss hidden>
          <span class="boss-name" data-boss-name></span>
          <span class="boss-hp" data-boss-hp></span>
          <span class="boss-bar"><span class="boss-fill" data-boss-fill></span></span>
          <span class="boss-status" data-boss-status></span>
        </div>
        <div class="board-wrap" data-board-wrap>
          <div class="board" data-board role="group" aria-label="Dungeon board"></div>
        </div>
        <footer class="bottombar">
          <button type="button" class="btn" data-flag-mode aria-pressed="false">🚩 Flag</button>
          <button type="button" class="btn" data-scroll aria-pressed="false">📜 ×1</button>
          <button
            type="button"
            class="btn"
            data-settings
            aria-haspopup="dialog"
            aria-label="Settings"
          >
            ⚙️ Settings
          </button>
        </footer>
        <div class="relic-tip" data-relic-tip hidden aria-live="polite"></div>
      </div>
    `;

    this.gameEl = root.querySelector<HTMLElement>('.game')!;
    this.board = root.querySelector<HTMLElement>('[data-board]')!;
    this.boardWrap = root.querySelector<HTMLElement>('[data-board-wrap]')!;
    this.legendEl = root.querySelector<HTMLElement>('[data-legend]')!;
    this.bossEl = root.querySelector<HTMLElement>('[data-boss]')!;
    this.bossNameEl = root.querySelector<HTMLElement>('[data-boss-name]')!;
    this.bossStatusEl = root.querySelector<HTMLElement>('[data-boss-status]')!;
    this.bossHpEl = root.querySelector<HTMLElement>('[data-boss-hp]')!;
    this.bossFill = root.querySelector<HTMLElement>('[data-boss-fill]')!;
    this.hintEl = root.querySelector<HTMLElement>('[data-hint]')!;
    this.messageEl = root.querySelector<HTMLElement>('[data-message]')!;
    this.floorEl = root.querySelector<HTMLElement>('[data-floor]')!;
    this.difficultyEl = root.querySelector<HTMLElement>('[data-difficulty]')!;
    this.seedEl = root.querySelector<HTMLElement>('[data-seed]')!;
    this.hpEl = root.querySelector<HTMLElement>('[data-hp]')!;
    this.maxHpEl = root.querySelector<HTMLElement>('[data-max-hp]')!;
    this.hpFill = root.querySelector<HTMLElement>('[data-hp-fill]')!;
    this.hpGroup = root.querySelector<HTMLElement>('[data-hp-group]')!;
    this.shieldEl = root.querySelector<HTMLElement>('[data-shield]')!;
    this.shieldGroup = root.querySelector<HTMLElement>('[data-shield-group]')!;
    this.levelEl = root.querySelector<HTMLElement>('[data-level]')!;
    this.levelGroup = root.querySelector<HTMLElement>('[data-level-group]')!;
    this.xpFill = root.querySelector<HTMLElement>('[data-xp-fill]')!;
    this.goldEl = root.querySelector<HTMLElement>('[data-gold]')!;
    this.goldGroup = root.querySelector<HTMLElement>('[data-gold-group]')!;
    this.relicEl = root.querySelector<HTMLElement>('[data-relics]')!;
    this.relicTipEl = root.querySelector<HTMLElement>('[data-relic-tip]')!;
    this.flagButton = root.querySelector<HTMLButtonElement>('[data-flag-mode]')!;
    this.scrollButton = root.querySelector<HTMLButtonElement>('[data-scroll]')!;
    const settingsButton = root.querySelector<HTMLButtonElement>('[data-settings]')!;
    const hintCloseButton = root.querySelector<HTMLButtonElement>('[data-hint-close]')!;

    this.flagButton.addEventListener('click', () => handlers.onToggleFlagMode());
    this.scrollButton.addEventListener('click', () => handlers.onScroll());
    settingsButton.addEventListener('click', () => handlers.onSettings());
    hintCloseButton.addEventListener('click', () => handlers.onDismissHint());

    const resizeObserver = new ResizeObserver(() => this.fit());
    resizeObserver.observe(this.boardWrap);
    this.resizeObserver = resizeObserver;
    window.addEventListener('resize', this.onWindowResize);
    window.addEventListener('orientationchange', this.onWindowResize);
  }

  /** Releases window/observer listeners before the view is replaced. */
  destroy(): void {
    this.resizeObserver.disconnect();
    window.removeEventListener('resize', this.onWindowResize);
    window.removeEventListener('orientationchange', this.onWindowResize);
    if (this.relicTipTimer !== null) window.clearTimeout(this.relicTipTimer);
    document
      .querySelectorAll('.effect-flash, .moment-banner, .floating-text')
      .forEach((element) => element.remove());
  }

  update(state: GameState, mode: GameViewMode, revealed: readonly number[] = []): void {
    this.floorEl.textContent = String(state.floor);
    this.difficultyEl.textContent = DIFFICULTIES[state.difficulty].name;
    this.difficultyEl.title = `${DIFFICULTIES[state.difficulty].name} difficulty`;
    this.seedEl.textContent = state.runSeed.toString(36).toUpperCase();

    this.flagButton.classList.toggle('is-active', mode.flagMode);
    this.flagButton.setAttribute('aria-pressed', String(mode.flagMode));

    this.scrollButton.textContent = mode.scrollMode ? '✕ Cancel' : `📜 ×${state.player.scrolls}`;
    this.scrollButton.classList.toggle('is-active', mode.scrollMode);
    this.scrollButton.setAttribute('aria-pressed', String(mode.scrollMode));
    this.scrollButton.title = mode.scrollMode
      ? 'Cancel scroll targeting'
      : `Scroll of Sight (${state.player.scrolls} in inventory)`;

    this.board.classList.toggle('is-targeting', mode.scrollMode);

    this.renderHud(state);
    this.renderRelics(state);
    this.renderLegend(state);
    this.renderBoss(state);

    if (
      this.cols !== state.width ||
      this.rows !== state.height ||
      this.buttons.length !== state.tiles.length
    ) {
      this.buildBoard(state);
    }

    const revealOrder = new Map<number, number>();
    revealed.forEach((index, order) => revealOrder.set(index, order));

    for (let index = 0; index < state.tiles.length; index += 1) {
      this.paintTile(this.buttons[index]!, state, index, mode.assist, revealOrder.get(index));
    }

    this.fit();
  }

  setMessage(text: string): void {
    this.messageEl.textContent = text;
  }

  /** The button for a tile, used to anchor the mark picker. */
  tileAt(index: number): HTMLButtonElement | null {
    return this.buttons[index] ?? null;
  }

  /**
   * The first-play hint shares the message slot: while it is visible the
   * message line is hidden so the board keeps its size on small screens.
   */
  setHintVisible(visible: boolean): void {
    this.hintVisible = visible;
    this.syncMessageVisibility();
  }

  /** A short floating number near the HUD element it belongs to. */
  showFloatingText(
    text: string,
    target: FloatingTarget,
    tone: 'positive' | 'negative' | 'gold' | 'level' = 'positive',
  ): void {
    const anchor = this.anchorFor(target);
    if (!anchor) return;

    const rect = anchor.getBoundingClientRect();
    const bubble = document.createElement('div');
    bubble.className = `floating-text floating-text--${tone}`;
    bubble.textContent = text;
    bubble.style.left = `${rect.left + rect.width / 2}px`;
    bubble.style.top = `${rect.top}px`;
    document.body.appendChild(bubble);

    const remove = (): void => bubble.remove();
    bubble.addEventListener('animationend', remove, { once: true });
    window.setTimeout(remove, 1400);
  }

  playDamage(): void {
    this.playFlash('damage');
    this.playShake();
  }

  playHeal(): void {
    this.playFlash('heal');
  }

  playLevelUp(): void {
    this.playFlash('levelup');
    this.levelGroup.classList.remove('is-level-up');
    void this.levelGroup.offsetWidth;
    this.levelGroup.classList.add('is-level-up');
    window.setTimeout(() => this.levelGroup.classList.remove('is-level-up'), 700);
  }

  playBossHit(): void {
    this.playFlash('boss');
    this.playShake();
    this.bossEl.classList.remove('is-hit');
    void this.bossEl.offsetWidth;
    this.bossEl.classList.add('is-hit');
    window.setTimeout(() => this.bossEl.classList.remove('is-hit'), 460);
  }

  playHydraEnrage(): void {
    this.playFlash('enrage');
    this.legendEl.classList.remove('is-enraged');
    void this.legendEl.offsetWidth;
    this.legendEl.classList.add('is-enraged');
    window.setTimeout(() => this.legendEl.classList.remove('is-enraged'), 700);
  }

  playVictoryMoment(kind: MomentKind): void {
    const banner = document.createElement('div');
    banner.className = `moment-banner moment-banner--${kind}`;
    banner.setAttribute('role', 'status');
    banner.innerHTML =
      kind === 'dragon'
        ? '<span class="moment-icon" aria-hidden="true">🐉</span><strong>The Dragon falls!</strong><span>A treasure chest appears.</span>'
        : kind === 'hydra'
          ? '<span class="moment-icon" aria-hidden="true">🐲</span><strong>The Hydra falls!</strong><span>Its treasure chest appears.</span>'
          : '<span class="moment-icon" aria-hidden="true">🎁</span><strong>Treasure!</strong><span>You escape the dungeon.</span>';
    document.body.appendChild(banner);
    this.playFlash('victory');

    const remove = (): void => banner.remove();
    banner.addEventListener('animationend', remove, { once: true });
    window.setTimeout(remove, 1800);
  }

  private anchorFor(target: FloatingTarget): HTMLElement | null {
    switch (target) {
      case 'hp':
        return this.hpGroup;
      case 'shield':
        return this.shieldGroup;
      case 'gold':
        return this.goldGroup;
      case 'scroll':
        return this.scrollButton;
      case 'level':
        return this.levelGroup;
    }
  }

  private playShake(): void {
    this.gameEl.classList.remove('is-damaged');
    void this.gameEl.offsetWidth;
    this.gameEl.classList.add('is-damaged');
    window.setTimeout(() => this.gameEl.classList.remove('is-damaged'), 400);
  }

  private playFlash(kind: FlashKind): void {
    const flash = document.createElement('div');
    flash.className = `effect-flash effect-flash--${kind}`;
    flash.setAttribute('aria-hidden', 'true');
    document.body.appendChild(flash);
    window.setTimeout(() => flash.remove(), 900);
  }

  private renderHud(state: GameState): void {
    const player = state.player;

    this.hpEl.textContent = String(player.hp);
    this.maxHpEl.textContent = String(player.maxHp);
    this.hpFill.style.width = `${player.maxHp > 0 ? (player.hp / player.maxHp) * 100 : 0}%`;
    this.hpGroup.classList.toggle('is-low', player.hp <= player.maxHp * 0.3);
    this.hpGroup.setAttribute('aria-label', `Hit points ${player.hp} of ${player.maxHp}`);

    this.shieldEl.textContent = String(player.shield);
    this.shieldGroup.setAttribute('aria-label', `Shield ${player.shield}`);

    const needed = xpForNextLevel(player.level);
    this.levelEl.textContent = String(player.level);
    this.xpFill.style.width = `${Math.min(100, (player.xp / needed) * 100)}%`;
    this.levelGroup.setAttribute(
      'aria-label',
      `Level ${player.level}, ${player.xp} of ${needed} XP`,
    );
    this.levelGroup.title = `Level ${player.level} — ${player.xp}/${needed} XP`;

    this.goldEl.textContent = String(player.gold);
    this.goldGroup.setAttribute('aria-label', `${player.gold} gold`);
  }

  private renderRelics(state: GameState): void {
    const relics = state.relics;
    this.relicEl.hidden = relics.length === 0;
    this.relicEl.replaceChildren();
    if (this.relicTipTimer !== null) {
      window.clearTimeout(this.relicTipTimer);
      this.relicTipTimer = null;
    }
    this.relicTipEl.hidden = true;

    for (const relic of relics) {
      const definition = RELICS[relic];
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'relic-chip';
      chip.textContent = definition.icon;
      chip.title = `${definition.name} — ${definition.description}`;
      chip.setAttribute(
        'aria-label',
        `${definition.name}: ${definition.description}. Tap for details.`,
      );
      chip.addEventListener('click', () => this.showRelicTip(chip, relic));
      this.relicEl.appendChild(chip);
    }
  }

  private showRelicTip(anchor: HTMLElement, relic: RelicId): void {
    const definition = RELICS[relic];
    const rect = anchor.getBoundingClientRect();
    this.relicTipEl.textContent = `${definition.icon} ${definition.name} — ${definition.description}`;
    this.relicTipEl.hidden = false;
    this.relicTipEl.style.left = `${Math.min(
      window.innerWidth - 12,
      Math.max(12, rect.left + rect.width / 2),
    )}px`;
    this.relicTipEl.style.top = `${rect.bottom + 6}px`;
    if (this.relicTipTimer !== null) window.clearTimeout(this.relicTipTimer);
    this.relicTipTimer = window.setTimeout(() => {
      this.relicTipEl.hidden = true;
      this.relicTipTimer = null;
    }, 2800);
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
      const overMarked = entry.marked > entry.remaining;
      const label =
        `${name}, power ${entry.power}, ${entry.remaining} of ${entry.total} undefeated` +
        (entry.marked > 0 ? `, ${entry.marked} marked` : '');

      const item = document.createElement('span');
      item.className =
        `legend-item${entry.remaining === 0 ? ' is-cleared' : ''}` +
        `${overMarked ? ' is-overmarked' : ''}`;
      item.setAttribute('role', 'listitem');
      item.setAttribute('aria-label', label);
      item.title = label;
      item.innerHTML =
        `<span class="legend-emoji" aria-hidden="true">${MONSTER_SPRITES[entry.monster]}</span>` +
        `<span class="legend-count">×${entry.remaining}</span>` +
        `<span class="legend-power">·${entry.power}</span>` +
        (entry.marked > 0
          ? `<span class="legend-marked legend-marked--full">(${entry.marked} marked)</span>` +
            `<span class="legend-marked legend-marked--short" aria-hidden="true">(${entry.marked})</span>`
          : '');
      return item;
    });

    this.legendEl.replaceChildren(...items);
    this.legendEl.hidden = false;
  }

  private renderBoss(state: GameState): void {
    const index = state.tiles.findIndex(
      (tile) =>
        tile.revealed &&
        tile.content.kind === 'monster' &&
        tile.content.alive &&
        tile.content.bossMaxHp !== undefined,
    );
    if (index < 0) {
      this.bossVisible = false;
      this.syncMessageVisibility();
      return;
    }

    const content = state.tiles[index]!.content;
    if (content.kind !== 'monster') {
      this.bossVisible = false;
      this.syncMessageVisibility();
      return;
    }

    const max = content.bossMaxHp ?? 0;
    const hp = content.bossHp ?? max;
    const name = MONSTERS[content.monster].name;
    let status = 'Tap it to attack';
    if (content.monster === 'dragon' && state.difficulty === 'hard') {
      status = 'The Dragon is awake 🔥';
    } else if (content.monster === 'hydraBody') {
      const heads = hydraHeadsAlive(state.tiles);
      status = heads > 0 ? `Heads protect it: ${heads} left` : 'The body is exposed';
    }

    this.bossNameEl.textContent = name;
    this.bossHpEl.textContent = `${hp}/${max}`;
    this.bossFill.style.width = `${max > 0 ? (hp / max) * 100 : 0}%`;
    this.bossStatusEl.textContent = status;
    this.bossEl.classList.toggle(
      'is-awake',
      content.monster === 'dragon' && state.difficulty === 'hard',
    );
    this.bossVisible = true;
    this.syncMessageVisibility();
    this.bossEl.setAttribute('aria-label', `${name}, ${hp} of ${max} boss HP. ${status}`);
  }

  private syncMessageVisibility(): void {
    this.hintEl.hidden = !this.hintVisible;
    this.messageEl.hidden = this.hintVisible || this.bossVisible;
    this.bossEl.hidden = !this.bossVisible;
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

  private paintTile(
    button: HTMLButtonElement,
    state: GameState,
    index: number,
    assist: boolean,
    revealOrder?: number,
  ): void {
    const tile = state.tiles[index]!;
    const row = Math.floor(index / state.width) + 1;
    const column = (index % state.width) + 1;
    const classes = ['tile'];
    let shownPower = 0;

    if (!tile.revealed) {
      classes.push('tile--hidden');

      if (tile.mark === null) {
        button.innerHTML = '';
      } else {
        classes.push('tile--marked');
        if (tile.mark === 'unknown') {
          classes.push('tile--marked-unknown');
          button.innerHTML = `<span class="flag">${FLAG_SPRITE}</span>`;
        } else {
          classes.push('tile--marked-monster');
          const base = monsterPower(tile.mark, state.difficulty);
          const markPower = currentMonsterPower(
            state.tiles,
            tile.mark,
            state.difficulty,
            relicPowerBonusFor(state.relics, base),
          );
          button.innerHTML =
            `<span class="sprite mark-sprite" aria-hidden="true">${MONSTER_SPRITES[tile.mark]}</span>` +
            `<span class="power mark-power">${markPower}</span>` +
            `<span class="mark-flag" aria-hidden="true">${FLAG_SPRITE}</span>`;
        }
      }
    } else {
      const content = tile.content;
      const collected = content.kind === 'item' && content.collected;

      classes.push('tile--revealed');
      if (collected) {
        // A picked-up item leaves an ordinary empty tile behind: no icon or tint.
        classes.push('tile--empty');
      } else {
        classes.push(`tile--${content.kind}`);
        if (content.kind === 'monster' && !content.alive) classes.push('tile--defeated');
      }

      shownPower = assist
        ? remainingPower(
            state.tiles,
            index,
            state.width,
            state.height,
            state.difficulty,
            state.relics,
          )
        : tile.adjacentPower;

      const sprite = collected ? null : spriteFor(content);
      button.innerHTML = `${sprite ? `<span class="sprite">${sprite}</span>` : ''}${powerMarkup(shownPower, assist)}`;
    }

    if (revealOrder !== undefined) {
      classes.push('tile--flip');
      button.style.animationDelay = `${Math.min(revealOrder * 18, 220)}ms`;
    } else {
      button.style.animationDelay = '';
    }

    button.className = classes.join(' ');
    button.setAttribute(
      'aria-label',
      describeTile(
        tile,
        row,
        column,
        shownPower,
        assist,
        state.difficulty,
        state.tiles,
        state.relics,
      ),
    );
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
