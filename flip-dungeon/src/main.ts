import './styles.css';
import { MONSTERS } from './config';
import { createRun, reveal, toggleFlag } from './game/actions';
import type { GameState } from './game/types';
import { dismissHint, isHintDismissed } from './storage';
import { attachBoardInput } from './ui/input';
import { GameView } from './ui/render';
import { ITEM_NAMES, ITEM_SPRITES, MONSTER_SPRITES } from './ui/sprites';

function randomSeed(): number {
  const buffer = new Uint32Array(1);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(buffer);
    return buffer[0]!;
  }
  return Math.floor(Math.random() * 0x100000000) >>> 0;
}

/** Short feedback for a reveal, based on the directly tapped tile. */
function describeReveal(state: GameState, indices: number[]): string {
  const first = indices[0];
  if (first === undefined) return '';
  const tile = state.tiles[first];
  if (!tile) return '';

  const content = tile.content;
  switch (content.kind) {
    case 'monster': {
      const definition = MONSTERS[content.monster];
      return `${MONSTER_SPRITES[content.monster]} A ${definition.name} (power ${definition.power}) lurks here.`;
    }
    case 'item': {
      const label =
        content.item === 'gold' && content.amount
          ? `${content.amount} gold`
          : ITEM_NAMES[content.item];
      return `${ITEM_SPRITES[content.item]} You spot: ${label}.`;
    }
    case 'stairs':
      return '🪜 Stairs down!';
    case 'empty':
      return indices.length > 1 ? `Cleared ${indices.length} tiles.` : '';
  }
}

class Game {
  private state: GameState;
  private flagMode = false;
  private hintShown: boolean;
  private readonly view: GameView;

  constructor(root: HTMLElement) {
    this.state = createRun(randomSeed());
    this.hintShown = !isHintDismissed();
    this.view = new GameView(root, {
      onToggleFlagMode: () => this.toggleFlagMode(),
      onNewRun: () => this.newRun(),
      onDismissHint: () => this.hideHint(),
    });

    attachBoardInput(this.view.board, {
      isFlagMode: () => this.flagMode,
      onReveal: (index) => this.handleReveal(index),
      onToggleFlag: (index) => this.handleFlag(index),
    });

    this.render();
    this.view.setHintVisible(this.hintShown);
    this.view.setMessage('Tap any tile to enter the dungeon.');
  }

  private render(): void {
    this.view.update(this.state, this.flagMode);
  }

  private hideHint(): void {
    if (!this.hintShown) return;

    this.hintShown = false;
    dismissHint(); // first play only — remembered in settings
    this.view.setHintVisible(false);
    if (this.state.status === 'awaitingFirstTap') {
      this.view.setMessage('Tap any tile to enter the dungeon.');
    }
  }

  private handleReveal(index: number): void {
    const result = reveal(this.state, index);

    if (result.state === this.state) {
      const tile = this.state.tiles[index];
      if (tile?.flagged) {
        this.view.setMessage('Flagged tiles are protected — unflag it first.');
      } else if (tile?.revealed) {
        this.view.setMessage('Already revealed.');
      }
      return;
    }

    this.state = result.state;
    this.render();
    this.hideHint();

    const event = result.events[0];
    this.view.setMessage(
      event?.type === 'revealed' ? describeReveal(this.state, event.indices) : '',
    );
  }

  private handleFlag(index: number): void {
    const result = toggleFlag(this.state, index);

    if (result.state === this.state) {
      if (this.state.tiles[index]?.revealed) {
        this.view.setMessage('Revealed tiles cannot be flagged.');
      }
      return;
    }

    this.state = result.state;
    this.render();
    this.view.setMessage(this.state.tiles[index]?.flagged ? 'Flag placed.' : 'Flag removed.');
  }

  private toggleFlagMode(): void {
    this.flagMode = !this.flagMode;
    this.render();
    this.view.setMessage(this.flagMode ? 'Flag mode on — tap tiles to flag.' : 'Flag mode off.');
  }

  private newRun(): void {
    this.state = createRun(randomSeed());
    this.flagMode = false;
    this.render();
    this.view.setMessage('Tap any tile to enter the dungeon.');
  }
}

const app = document.querySelector<HTMLDivElement>('#app');
if (!app) throw new Error('Missing #app root element.');
new Game(app);
