import {
  ACHIEVEMENTS,
  CLASSES,
  CLASS_ORDER,
  CLEAR_BONUS_GOLD,
  DIFFICULTIES,
  DIFFICULTY_ORDER,
  MONSTERS,
  hasShopAfter,
  hasShopLater,
  scaleGold,
} from '../config';
import { hasRelic } from '../game/loadout';
import {
  floorGains,
  isFloorCleared,
  shopOfferBlockReason,
  shopOffersFor,
  type ShopBlockReason,
} from '../game/progression';
import type {
  ClassId,
  Difficulty,
  GameState,
  MetaState,
  RunStats,
  RunSummary,
  ShopOfferId,
} from '../game/types';
import type { BestResult } from '../storage';
import { guardGhostClicks } from './clickGuard';
import { ITEM_SPRITES } from './sprites';

export interface ConfirmOptions {
  title: string;
  body?: string;
  confirmLabel: string;
  cancelLabel?: string;
  onConfirm: () => void;
}

export interface EndScreenOptions {
  onRestart: () => void;
  onTitle: () => void;
  summary?: RunSummary;
}

function createOverlay(): HTMLDivElement {
  const overlay = document.createElement('div');
  overlay.className = 'overlay';
  // A mobile tap that opened this overlay can emit a compatibility click on
  // its backdrop; let the overlay settle before accepting interaction.
  guardGhostClicks(overlay);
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

function appendStats(dialog: HTMLElement, rows: [string, string][]): void {
  const stats = document.createElement('dl');
  stats.className = 'stats';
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
}

function appendSeed(dialog: HTMLElement, state: GameState): void {
  const seedLine = document.createElement('p');
  seedLine.className = 'dialog-seed';
  seedLine.textContent = `Seed #${state.runSeed.toString(36).toUpperCase()}`;
  seedLine.title = `Run seed ${state.runSeed}`;
  dialog.appendChild(seedLine);
}

function runStatRows(state: GameState): [string, string][] {
  const stats: RunStats = state.stats;
  return [
    ['Difficulty', DIFFICULTIES[state.difficulty].name],
    ['Class', CLASSES[state.classId].name],
    ['Floor reached', String(state.floor)],
    ['Level', String(state.player.level)],
    ['Gold left', String(state.player.gold)],
    ['Gold earned', String(stats.goldEarned)],
    ['Gold spent', String(stats.goldSpent)],
    ['Monsters slain', String(stats.monstersSlain)],
    ['Tiles revealed', String(stats.tilesRevealed)],
  ];
}

function appendGemSummary(dialog: HTMLElement, summary: RunSummary | undefined): void {
  if (!summary) return;

  const heading = document.createElement('h3');
  heading.className = 'gem-heading';
  heading.textContent = `💎 Gems +${summary.gems.grandTotal}`;
  dialog.appendChild(heading);

  const rows: [string, string][] = [
    ['Floors completed', `+${summary.gems.floorsCompleted}`],
    ['Floors fully cleared', `+${summary.gems.floorsCleared}`],
    ['Boss defeated', `+${summary.gems.boss}`],
    ['Difficulty', `×${summary.gems.difficultyMultiplier}`],
  ];
  if (summary.gems.cursedMultiplier > 1) {
    rows.push(['Cursed Idol', `×${summary.gems.cursedMultiplier}`]);
  }
  if (summary.gems.achievementGems > 0) {
    rows.push(['Achievements', `+${summary.gems.achievementGems}`]);
  }
  rows.push(['Run total', `${summary.gems.grandTotal} 💎`]);
  appendStats(dialog, rows);

  if (summary.achievements.length > 0) {
    const earned = document.createElement('div');
    earned.className = 'gem-achievements';
    earned.innerHTML =
      '<h3 class="gem-heading">Achievements earned</h3>' +
      `<ul>${summary.achievements
        .map((id) => {
          const achievement = ACHIEVEMENTS[id];
          return `<li><span aria-hidden="true">${achievement.icon}</span> ${achievement.name} <strong>+${achievement.reward} 💎</strong></li>`;
        })
        .join('')}</ul>`;
    dialog.appendChild(earned);
  }

  if (summary.newUnlockAffordable) {
    const hint = document.createElement('p');
    hint.className = 'gem-unlock-hint';
    hint.textContent = 'New unlock affordable! Visit Camp ⛺.';
    dialog.appendChild(hint);
  }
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

export interface TitleOptions {
  best: BestResult;
  selected: Difficulty;
  unlocks: Difficulty[];
  canContinue: boolean;
  continueDifficulty: Difficulty | null;
  meta: MetaState;
  selectedClass: ClassId;
  onSelectDifficulty: (difficulty: Difficulty) => void;
  onSelectClass: (classId: ClassId) => void;
  onNewRun: () => void;
  onContinue: () => void;
  onHowToPlay: () => void;
  onCamp: () => void;
}

/** Title screen (§5.1). Continue appears only when a valid saved run exists. */
export function showTitle(root: HTMLElement, options: TitleOptions): void {
  const selected = DIFFICULTIES[options.selected];
  const best =
    options.best.runs === 0
      ? `Best on ${selected.name}: —`
      : `Best on ${selected.name}: Floor ${options.best.floor}, Level ${options.best.level}, ${options.best.gold} gold`;
  const record =
    options.best.runs === 0
      ? 'No completed runs yet'
      : `${options.best.runs} ${options.best.runs === 1 ? 'run' : 'runs'} · ${options.best.wins} ${options.best.wins === 1 ? 'win' : 'wins'}`;
  const continueLabel = options.continueDifficulty
    ? `Continue (${DIFFICULTIES[options.continueDifficulty].name})`
    : 'Continue';

  const cards = DIFFICULTY_ORDER.map((id, index) => {
    const preset = DIFFICULTIES[id];
    const unlocked = options.unlocks.includes(id);
    const isSelected = id === options.selected;
    const previous = index > 0 ? DIFFICULTY_ORDER[index - 1] : null;
    const hint =
      !unlocked && previous
        ? `Win on ${DIFFICULTIES[previous].name} to unlock`
        : isSelected
          ? 'Selected'
          : 'Select';
    const label = unlocked
      ? `${preset.name}${isSelected ? ', selected' : ''}`
      : `${preset.name}, locked. ${hint}`;
    return `
      <button
        type="button"
        class="difficulty-card${isSelected ? ' is-selected' : ''}"
        data-difficulty="${id}"
        role="radio"
        aria-checked="${isSelected}"
        aria-label="${label}"
        ${unlocked ? '' : 'disabled aria-disabled="true"'}
      >
        <span class="difficulty-name">
          ${unlocked ? '' : '<span class="difficulty-lock" aria-hidden="true">🔒</span>'}
          ${preset.name}
        </span>
        <span class="difficulty-hint">${hint}</span>
      </button>
    `;
  }).join('');

  const classCards = CLASS_ORDER.map((id) => {
    const definition = CLASSES[id];
    const unlocked = options.meta.unlockedClasses.includes(id);
    const isSelected = id === options.selectedClass;
    const cost = definition.cost > 0 ? ` · ${definition.cost} 💎` : '';
    const label = unlocked
      ? `${definition.name}${isSelected ? ', selected' : ''}`
      : `${definition.name}, locked${cost}`;
    return `
      <button
        type="button"
        class="class-card${isSelected ? ' is-selected' : ''}${unlocked ? '' : ' is-locked'}"
        data-class="${id}"
        role="radio"
        aria-checked="${isSelected}"
        aria-label="${label}"
        title="${definition.description}"
        ${unlocked ? '' : 'disabled aria-disabled="true"'}
      >
        <span class="class-icon" aria-hidden="true">${unlocked ? definition.icon : '🔒'}</span>
        <span class="class-name">${definition.name}</span>
        <span class="class-hint">${isSelected ? 'Selected' : unlocked ? 'Select' : `Unlock in Camp${cost}`}</span>
      </button>
    `;
  }).join('');

  const classDetail = CLASSES[options.selectedClass].description;

  root.innerHTML = `
    <div class="title-screen">
      <main class="title-card">
        <p class="title-kicker">Minesweeper meets a dungeon crawl</p>
        <h1 class="title-logo"><span aria-hidden="true">⚔️</span> Flip Dungeon</h1>
        <p class="title-tagline">
          Flip tiles, read the numbers, fight what you must, and reach floor 10 to slay the Dragon.
        </p>
        <p class="title-gems" aria-label="${options.meta.gems} gems">💎 ${options.meta.gems} gems</p>
        <div class="difficulty-picker" role="radiogroup" aria-label="Difficulty">
          ${cards}
        </div>
        <p class="difficulty-detail">${selected.description}</p>
        <h2 class="title-section-label">Class</h2>
        <div class="class-picker" role="radiogroup" aria-label="Class">
          ${classCards}
        </div>
        <p class="class-detail">${classDetail}</p>
        <div class="title-actions">
          ${
            options.canContinue
              ? `<button type="button" class="btn btn-primary" data-continue>${continueLabel}</button>`
              : ''
          }
          <button type="button" class="btn${options.canContinue ? '' : ' btn-primary'}" data-new-run>New Run</button>
          <button type="button" class="btn" data-camp>⛺ Camp</button>
          <button type="button" class="btn title-howto-button" data-how-to-play>How to Play</button>
        </div>
        <p class="title-best">${best}</p>
        <p class="title-record">${record}</p>
      </main>
    </div>
  `;

  for (const button of root.querySelectorAll<HTMLButtonElement>('[data-difficulty]')) {
    button.addEventListener('click', () => {
      if (button.disabled) return;
      const difficulty = button.dataset.difficulty as Difficulty | undefined;
      if (difficulty) options.onSelectDifficulty(difficulty);
    });
  }
  for (const button of root.querySelectorAll<HTMLButtonElement>('[data-class]')) {
    button.addEventListener('click', () => {
      if (button.disabled) return;
      const classId = button.dataset.class as ClassId | undefined;
      if (classId) options.onSelectClass(classId);
    });
  }

  root.querySelector<HTMLButtonElement>('[data-continue]')?.addEventListener('click', () => {
    options.onContinue();
  });
  root.querySelector<HTMLButtonElement>('[data-new-run]')?.addEventListener('click', () => {
    options.onNewRun();
  });
  root.querySelector<HTMLButtonElement>('[data-camp]')?.addEventListener('click', () => {
    options.onCamp();
  });
  root.querySelector<HTMLButtonElement>('[data-how-to-play]')?.addEventListener('click', () => {
    options.onHowToPlay();
  });

  (
    root.querySelector<HTMLButtonElement>('[data-continue]') ??
    root.querySelector<HTMLButtonElement>('[data-new-run]')
  )?.focus();
}

const SHOP_ICONS: Record<ShopOfferId, string> = {
  potion: ITEM_SPRITES.potion,
  scroll: ITEM_SPRITES.scroll,
  shield: ITEM_SPRITES.shield,
  maxHp: ITEM_SPRITES.heart,
};

const BLOCK_LABEL: Record<ShopBlockReason, string> = {
  bought: 'Sold',
  gold: 'Not enough gold',
  'full-hp': 'HP is full',
  'shield-full': 'Shield is full',
  'scroll-cap': 'At scroll cap',
};

export interface ShopOptions {
  state: GameState;
  /** Applies a purchase and returns the updated state. */
  onBuy: (offerId: ShopOfferId) => GameState;
  onContinue: () => void;
}

/**
 * Between-floor summary and shop (§2.6, §2.8). The floor summary and offers
 * share one compact screen so mobile players get one clear decision point.
 */
export function showShop(options: ShopOptions): void {
  const overlay = createOverlay();
  overlay.classList.add('shop-overlay');

  const dialog = document.createElement('div');
  dialog.className = 'dialog shop';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', 'shop-title');
  overlay.appendChild(dialog);

  let state = options.state;
  let purchaseMessage = '';

  const render = (focusShop = false): void => {
    const gains = floorGains(state);
    const cleared = isFloorCleared(state.tiles);
    const nextFloor = state.floor + 1;
    const canShop = hasShopAfter(state.difficulty, state.floor);
    const canEarnClearBonus =
      hasShopLater(state.difficulty, state.floor) && !hasRelic(state.relics, 'treasureMap');
    const offers = shopOffersFor(state.difficulty, state.maxHpBought, state.classId, state.relics);
    const difficultyName = DIFFICULTIES[state.difficulty].name;

    dialog.innerHTML = `
      <h2 id="shop-title">Floor ${state.floor} ${cleared ? 'cleared' : 'complete'}</h2>
      <p class="shop-sub">
        ${difficultyName} ·
        ${
          cleared && canEarnClearBonus
            ? `clear bonus: +${scaleGold(CLEAR_BONUS_GOLD, state.difficulty)} gold. `
            : 'the stairs are behind you. '
        }${canShop ? `Catch your breath, then descend to floor ${nextFloor}.` : `No shop after this floor — continue to floor ${nextFloor}.`}
      </p>
      <dl class="stats shop-summary">
        <div><dt>Monsters slain</dt><dd>${gains.monstersSlain}</dd></div>
        <div><dt>Gold earned</dt><dd>+${gains.goldEarned}</dd></div>
        <div><dt>Tiles revealed</dt><dd>${gains.tilesRevealed}</dd></div>
        <div><dt>HP / shield</dt><dd>${state.player.hp}/${state.player.maxHp} · ${state.player.shield}</dd></div>
      </dl>
      ${
        canShop
          ? `
        <h3 class="shop-heading">Shop</h3>
        <div class="shop-offers">
          ${offers
            .map((offer) => {
              const block = shopOfferBlockReason(state, offer);
              const disabled = block === null ? '' : ' disabled';
              const label =
                block === null
                  ? `${offer.name}: ${offer.description}, ${offer.price} gold`
                  : `${offer.name}: ${BLOCK_LABEL[block]}`;
              return `
                <button
                  type="button"
                  class="shop-offer"
                  data-offer="${offer.id}"
                  aria-label="${label}"
                  title="${label}"${disabled}
                >
                  <span class="shop-offer-icon" aria-hidden="true">${SHOP_ICONS[offer.id]}</span>
                  <span class="shop-offer-text">
                    <span class="shop-offer-name">${offer.name}</span>
                    <span class="shop-offer-detail">${offer.description}</span>
                  </span>
                  <span class="shop-offer-price">${
                    block === null ? `${offer.price} 💰` : BLOCK_LABEL[block]
                  }</span>
                </button>
              `;
            })
            .join('')}
        </div>
      `
          : '<p class="shop-no-shop">No shop on this floor. Your gold and gear carry to the next floor.</p>'
      }
      <p class="shop-gold">💰 ${state.player.gold} gold${
        gains.goldSpent > 0 ? ` · spent ${gains.goldSpent} here` : ''
      }</p>
      <p class="shop-message" role="status" aria-live="polite">${purchaseMessage}</p>
      <div class="dialog-actions">
        <button type="button" class="btn btn-primary" data-continue>To floor ${nextFloor}</button>
      </div>
    `;

    for (const button of dialog.querySelectorAll<HTMLButtonElement>('[data-offer]')) {
      button.addEventListener('click', () => {
        const offerId = button.dataset.offer as ShopOfferId | undefined;
        if (!offerId) return;
        const before = state;
        state = options.onBuy(offerId);
        if (state === before) return;
        purchaseMessage = `Bought ${offers.find((offer) => offer.id === offerId)?.name ?? 'item'}.`;
        render(true);
      });
    }

    const continueButton = dialog.querySelector<HTMLButtonElement>('[data-continue]');
    continueButton?.addEventListener('click', () => {
      overlay.remove();
      options.onContinue();
    });

    if (focusShop) {
      const nextOffer = dialog.querySelector<HTMLButtonElement>('.shop-offer:not([disabled])');
      (nextOffer ?? continueButton)?.focus();
    }
  };

  render();
  const firstOffer = dialog.querySelector<HTMLButtonElement>('.shop-offer:not([disabled])');
  (firstOffer ?? dialog.querySelector<HTMLButtonElement>('[data-continue]'))?.focus();
}

/** Victory screen after opening the final boss's chest (§2.9). */
export function showVictory(state: GameState, options: EndScreenOptions): void {
  const overlay = createOverlay();
  const { dialog } = createDialog('victory-title', 'Victory!');

  const text = document.createElement('p');
  text.textContent =
    state.difficulty === 'hell'
      ? 'The Hydra falls and its treasure chest opens. You escape the dungeon richer than you entered.'
      : 'The Dragon falls and its treasure chest opens. You escape the dungeon richer than you entered.';
  dialog.appendChild(text);

  appendStats(dialog, runStatRows(state));
  appendGemSummary(dialog, options.summary);
  appendSeed(dialog, state);

  const actions = createActions();
  const restart = createButton('Play again', true);
  const title = createButton('Title');
  actions.append(title, restart);
  dialog.appendChild(actions);
  overlay.appendChild(dialog);

  restart.addEventListener('click', () => {
    overlay.remove();
    options.onRestart();
  });
  title.addEventListener('click', () => {
    overlay.remove();
    options.onTitle();
  });

  restart.focus();
}

/** End-of-run summary (§2.9). Stays open until the player starts again. */
export function showGameOver(state: GameState, options: EndScreenOptions): void {
  const overlay = createOverlay();
  const { dialog } = createDialog('gameover-title', 'You died');

  const cause = document.createElement('p');
  cause.textContent = state.causeOfDeath
    ? `A ${MONSTERS[state.causeOfDeath].name} struck you down on floor ${state.floor}.`
    : `You fell on floor ${state.floor}.`;
  dialog.appendChild(cause);

  appendStats(dialog, runStatRows(state));
  appendGemSummary(dialog, options.summary);
  appendSeed(dialog, state);

  const actions = createActions();
  const title = createButton('Title');
  const restart = createButton('Play again', true);
  actions.append(title, restart);
  dialog.appendChild(actions);
  overlay.appendChild(dialog);

  restart.addEventListener('click', () => {
    overlay.remove();
    options.onRestart();
  });
  title.addEventListener('click', () => {
    overlay.remove();
    options.onTitle();
  });

  restart.focus();
}
