import './styles.css';
import {
  CLEAR_BONUS_GOLD,
  getFloorConfigForDifficulty,
  hasShopLater,
  MONSTERS,
  monsterPower,
  RELICS,
  scaleGold,
  scrollCarryCap,
} from './config';
import { createDevRun, readDevOptions } from './dev';
import {
  buy,
  chooseRelic,
  createRun,
  descend,
  leaveShop,
  reveal,
  setMark,
  useScroll,
} from './game/actions';
import { currentMonsterPower, hydraHeadsAlive } from './game/board';
import { hasRelic, relicPowerBonusFor } from './game/loadout';
import { dragonIsAwake, isFloorCleared } from './game/progression';
import type { ClassId, Difficulty, GameEvent, GameState, MetaState, TileMark } from './game/types';
import {
  addGems,
  clearRun,
  dismissHint,
  loadRun,
  purchaseClass,
  purchaseRelic,
  readBestResult,
  readMeta,
  readSettings,
  readUnlocks,
  recordMetaRun,
  recordRun,
  saveRun,
  setAssistEnabled,
  setMotionSetting,
  setSelectedClass,
  setSoundEnabled,
  unlockAllDifficulties,
  type BestResult,
  type MotionSetting,
} from './storage';
import { showCamp } from './ui/camp';
import { openHowToPlay } from './ui/howToPlay';
import { attachBoardInput } from './ui/input';
import { openMarkPicker, type MarkPickerMonster } from './ui/markPicker';
import { applyMotionPreference, watchSystemMotion } from './ui/motion';
import { installPwaUpdatePrompt } from './ui/pwa';
import { showRelicChoice } from './ui/relicChoice';
import { GameView } from './ui/render';
import { showConfirm, showGameOver, showShop, showTitle, showVictory } from './ui/screens';
import { openSettings } from './ui/settings';
import { sound } from './ui/sound';
import { ITEM_NAMES, ITEM_SPRITES, MONSTER_SPRITES } from './ui/sprites';

function randomSeed(): number {
  const buffer = new Uint32Array(1);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(buffer);
    return buffer[0]!;
  }
  return Math.floor(Math.random() * 0x100000000) >>> 0;
}

type CollectedEvent = Extract<GameEvent, { type: 'collected' }>;

function describeCollected(before: GameState, after: GameState, event: CollectedEvent): string {
  switch (event.item) {
    case 'gold':
      return `${ITEM_SPRITES.gold} +${event.amount ?? 0} gold.`;
    case 'potion': {
      const healed = after.player.hp - before.player.hp;
      return healed > 0
        ? `${ITEM_SPRITES.potion} +${healed} HP.`
        : `${ITEM_SPRITES.potion} Already at full HP.`;
    }
    case 'shield':
      return after.player.shield > before.player.shield
        ? `🛡️ +${after.player.shield - before.player.shield} shield (now ${after.player.shield}).`
        : `${ITEM_SPRITES.gold} Shield maxed — +${event.amount ?? 0} gold.`;
    case 'scroll':
      return after.player.scrolls > before.player.scrolls
        ? `${ITEM_SPRITES.scroll} Scroll of Sight added.`
        : `${ITEM_SPRITES.gold} Scroll cap — +${event.amount ?? 0} gold.`;
    case 'heart':
      return `${ITEM_SPRITES.heart} +${after.player.maxHp - before.player.maxHp} max HP.`;
    case 'chest':
      return after.difficulty === 'hell'
        ? "🎁 You claim the Hydra's treasure!"
        : "🎁 You claim the Dragon's treasure!";
  }
}

/** Short feedback for a reveal/combat/collection action. */
function describeResult(before: GameState, after: GameState, events: GameEvent[]): string {
  if (events.some((event) => event.type === 'died')) {
    return `You fell on floor ${after.floor}.`;
  }

  if (events.some((event) => event.type === 'won')) {
    return after.difficulty === 'hell'
      ? "You claim the Hydra's treasure!"
      : "You claim the Dragon's treasure!";
  }

  const fought = events.find((event) => event.type === 'fought');
  if (fought?.type === 'fought' && fought.bossDamage !== undefined) {
    const name = MONSTERS[fought.monster].name;
    if (fought.killed) {
      const base = `💥 You strike the ${name} for ${fought.bossDamage} — it falls! +${fought.xp} XP.`;
      if (events.some((event) => event.type === 'chestAppeared')) {
        return `${base} A treasure chest appears!`;
      }
      return base;
    }

    let hit = '';
    if (fought.absorbed > 0 && fought.damage > 0) {
      hit = ` It shatters ${fought.absorbed} shield and hits you for ${fought.damage}.`;
    } else if (fought.absorbed > 0) {
      hit = ` Your shield absorbs ${fought.absorbed}.`;
    } else if (fought.damage > 0) {
      hit = ` It hits you for ${fought.damage}.`;
    }
    return `You strike the ${name} for ${fought.bossDamage}.${hit} ${name} HP ${fought.bossHp}/${fought.bossMaxHp}.`;
  }

  if (fought?.type === 'fought') {
    const name = MONSTERS[fought.monster].name;
    let hit: string;
    if (fought.absorbed > 0 && fought.damage > 0) {
      hit = `${name} hits your shield for ${fought.absorbed} and you for ${fought.damage}`;
    } else if (fought.absorbed > 0) {
      hit = `${name} hits your shield for ${fought.absorbed}`;
    } else if (fought.damage > 0) {
      hit = `${name} hits you for ${fought.damage}`;
    } else {
      hit = `${name} can't hurt you`;
    }
    const base =
      `${MONSTER_SPRITES[fought.monster]} ${hit} — slain!` +
      (fought.xp > 0 ? ` +${fought.xp} XP.` : '');

    if (fought.monster === 'hydraHead') {
      const enraged = events.find((event) => event.type === 'hydraEnraged');
      if (enraged?.type === 'hydraEnraged') {
        return `${base} The remaining heads enrage (now power ${enraged.power}).`;
      }
      if (events.some((event) => event.type === 'hydraHeadsCleared')) {
        return `${base} The Hydra's body is exposed!`;
      }
    }

    if (events.some((event) => event.type === 'chestAppeared')) {
      return `${base} The ${name} falls — a treasure chest appears!`;
    }
    const levelled = events.some((event) => event.type === 'levelUp');
    return levelled ? `${base} Level up!` : base;
  }

  const awake = events.find((event) => event.type === 'awakeDamage');
  if (awake?.type === 'awakeDamage') {
    if (awake.absorbed > 0 && awake.damage > 0) {
      return `The Dragon is awake 🔥 your shield takes ${awake.absorbed}, you take ${awake.damage} HP.`;
    }
    if (awake.absorbed > 0) {
      return `The Dragon is awake 🔥 your shield takes ${awake.absorbed}.`;
    }
    return `The Dragon is awake 🔥 −${awake.damage} HP.`;
  }

  const collected = events.find((event) => event.type === 'collected');
  if (collected?.type === 'collected') return describeCollected(before, after, collected);

  const revealed = events.find((event) => event.type === 'revealed');
  if (revealed?.type === 'revealed') {
    const index = revealed.indices[0];
    const tile = index === undefined ? undefined : after.tiles[index];
    if (!tile) return '';

    switch (tile.content.kind) {
      case 'item': {
        const label =
          tile.content.item === 'gold' && tile.content.amount
            ? `${tile.content.amount} gold`
            : ITEM_NAMES[tile.content.item];
        return `${ITEM_SPRITES[tile.content.item]} You spot: ${label}.`;
      }
      case 'stairs':
        return '⬇️ Stairs down! Tap them to descend.';
      case 'empty':
        return revealed.indices.length > 1 ? `Cleared ${revealed.indices.length} tiles.` : '';
      case 'monster':
        if (tile.content.monster === 'dragon' && tile.content.bossMaxHp !== undefined) {
          return dragonIsAwake(after)
            ? 'The Dragon is awake 🔥 Every other tile reveal costs 1 HP.'
            : 'The Dragon rises — tap it to attack. Its boss HP is shown above.';
        }
        if (tile.content.monster === 'hydraBody') {
          return 'The Hydra body. Its heads protect it — slay all four heads.';
        }
        if (tile.content.monster === 'hydraHead') {
          return 'A Hydra head! It counts toward nearby numbers.';
        }
        return '';
    }
  }

  return '';
}

function revealedIndices(events: GameEvent[]): number[] {
  const revealed = events.find((event) => event.type === 'revealed');
  return revealed?.type === 'revealed' ? revealed.indices : [];
}

class Game {
  private state!: GameState;
  private flagMode = false;
  private scrollMode = false;
  private assist: boolean;
  private hintShown: boolean;
  private soundEnabled: boolean;
  private motion: MotionSetting;
  private runEnded = false;
  private view: GameView | null = null;
  private detachInput: (() => void) | null = null;
  private endTimer: number | null = null;
  private best: BestResult;
  private unlocks: Difficulty[];
  private meta: MetaState;
  private selectedClass: ClassId;
  private selectedDifficulty: Difficulty = 'normal';
  private difficultyChosen = false;
  private savedRun: GameState | null = null;
  private readonly root: HTMLElement;

  constructor(root: HTMLElement) {
    this.root = root;
    const settings = readSettings();
    this.assist = settings.remainingPowerAssist;
    this.hintShown = !settings.hintDismissed;
    this.soundEnabled = settings.sound;
    this.motion = settings.motion;
    sound.setEnabled(this.soundEnabled);
    applyMotionPreference(this.motion);
    watchSystemMotion(() => {
      if (this.motion === 'system') applyMotionPreference(this.motion);
    });
    this.installAudioUnlock();

    this.meta = readMeta();
    if (import.meta.env.DEV) {
      const dev = readDevOptions(window.location.search);
      if (dev?.unlockAll) unlockAllDifficulties();
      if (dev?.gems) addGems(dev.gems);
      if (dev?.difficulty) {
        this.selectedDifficulty = dev.difficulty;
        this.difficultyChosen = true;
      }
    }
    this.meta = readMeta();
    this.selectedClass = this.meta.selectedClass;

    this.unlocks = readUnlocks();
    this.best = readBestResult(this.selectedDifficulty);
    this.showTitleScreen();
  }

  private teardownGame(): void {
    this.detachInput?.();
    this.detachInput = null;
    if (this.endTimer !== null) {
      window.clearTimeout(this.endTimer);
      this.endTimer = null;
    }
    this.view?.destroy();
    this.view = null;
    this.root.replaceChildren();
  }

  private installAudioUnlock(): void {
    const unlock = (): void => sound.unlock();
    document.addEventListener('pointerdown', unlock, { once: true, capture: true });
    document.addEventListener('keydown', unlock, { once: true, capture: true });
  }

  private showTitleScreen(): void {
    this.teardownGame();
    this.unlocks = readUnlocks();
    this.meta = readMeta();
    if (!this.meta.unlockedClasses.includes(this.selectedClass)) {
      this.selectedClass = this.meta.selectedClass;
    }
    this.savedRun = loadRun();
    if (
      !this.difficultyChosen &&
      this.savedRun &&
      this.unlocks.includes(this.savedRun.difficulty)
    ) {
      this.selectedDifficulty = this.savedRun.difficulty;
    }
    if (!this.unlocks.includes(this.selectedDifficulty)) {
      this.selectedDifficulty = 'normal';
    }
    this.best = readBestResult(this.selectedDifficulty);
    showTitle(this.root, {
      best: this.best,
      selected: this.selectedDifficulty,
      unlocks: this.unlocks,
      canContinue: this.savedRun !== null,
      continueDifficulty: this.savedRun?.difficulty ?? null,
      meta: this.meta,
      selectedClass: this.selectedClass,
      onSelectDifficulty: (difficulty) => {
        if (!this.unlocks.includes(difficulty)) return;
        this.difficultyChosen = true;
        this.selectedDifficulty = difficulty;
        this.showTitleScreen();
      },
      onSelectClass: (classId) => {
        if (!this.meta.unlockedClasses.includes(classId)) return;
        this.meta = setSelectedClass(classId);
        this.selectedClass = this.meta.selectedClass;
        this.showTitleScreen();
      },
      onNewRun: () => this.promptNewRun(),
      onContinue: () => this.continueRun(),
      onHowToPlay: () => openHowToPlay(),
      onCamp: () => this.openCamp(),
    });
  }

  private openCamp(): void {
    showCamp({
      meta: this.meta,
      onUnlockRelic: (relic) => {
        this.meta = purchaseRelic(relic);
        return this.meta;
      },
      onUnlockClass: (classId) => {
        this.meta = purchaseClass(classId);
        return this.meta;
      },
      onClose: () => this.showTitleScreen(),
    });
  }

  private startRun(): void {
    this.state = this.newInitialState();
    this.selectedDifficulty = this.state.difficulty;
    this.flagMode = false;
    this.scrollMode = false;
    this.runEnded = false;
    this.savedRun = null;
    saveRun(this.state);
    this.buildGame();
    this.view?.setHintVisible(this.hintShown);
    this.view?.setMessage('Tap any tile to enter the dungeon.');
  }

  private continueRun(): void {
    const state = this.savedRun ?? loadRun();
    if (!state) {
      this.showTitleScreen();
      return;
    }

    this.savedRun = null;
    this.state = state;
    this.selectedDifficulty = state.difficulty;
    this.flagMode = false;
    this.scrollMode = false;
    this.runEnded = false;
    this.buildGame();

    if (state.status === 'shop') {
      this.view?.setHintVisible(false);
      this.view?.setMessage(`Floor ${state.floor} complete.`);
      this.openShop();
      return;
    }

    if (state.status === 'dead' || state.status === 'won') {
      this.view?.setHintVisible(false);
      this.checkRunEnd(true);
      return;
    }

    this.view?.setHintVisible(this.hintShown);
    this.view?.setMessage(
      state.status === 'awaitingFirstTap' ? 'Tap any tile to enter the dungeon.' : 'Run resumed.',
    );
  }

  private buildGame(): void {
    this.teardownGame();
    this.view = new GameView(this.root, {
      onToggleFlagMode: () => this.toggleFlagMode(),
      onScroll: () => this.toggleScrollMode(),
      onSettings: () => this.openSettingsMenu(),
      onDismissHint: () => this.hideHint(),
    });

    this.detachInput = attachBoardInput(this.view.board, {
      isFlagMode: () => this.flagMode && !this.scrollMode,
      onReveal: (index) => this.handleReveal(index),
      onMark: (index) => this.requestMark(index),
      onMarkValue: (index, mark) => this.applyMark(index, mark),
      onMarkPower: (index, power) => this.applyMarkPower(index, power),
    });

    this.render();
  }

  private render(revealed: readonly number[] = []): void {
    this.view?.update(
      this.state,
      {
        flagMode: this.flagMode,
        scrollMode: this.scrollMode,
        assist: this.assist,
      },
      revealed,
    );
  }

  /**
   * Dev-only URL shortcuts (`?seed=123`, `?floor=5`) are read here and the
   * branch is compiled out of production builds.
   */
  private newInitialState(): GameState {
    const seed = randomSeed();

    if (import.meta.env.DEV) {
      const dev = readDevOptions(window.location.search);
      if (dev) {
        return createDevRun(dev, seed, this.selectedDifficulty, {
          classId: this.selectedClass,
          relicPool: this.meta.unlockedRelics,
        });
      }
    }

    return createRun(seed, 1, this.selectedDifficulty, {
      classId: this.selectedClass,
      relicPool: this.meta.unlockedRelics,
    });
  }

  private hideHint(): void {
    if (!this.hintShown) return;

    this.hintShown = false;
    dismissHint(); // first play only — remembered in settings
    this.view?.setHintVisible(false);
    if (this.state.status === 'awaitingFirstTap') {
      this.view?.setMessage('Tap any tile to enter the dungeon.');
    }
  }

  private handleReveal(index: number): void {
    if (this.state.status !== 'playing' && this.state.status !== 'awaitingFirstTap') return;

    if (this.scrollMode) {
      this.applyScroll(index);
      return;
    }

    const tile = this.state.tiles[index];
    if (tile?.revealed && tile.content.kind === 'stairs') {
      this.promptDescend();
      return;
    }

    const before = this.state;
    const result = reveal(before, index);

    if (result.state === before) {
      this.describeNoop(index);
      return;
    }

    this.state = result.state;
    saveRun(this.state);
    this.render(revealedIndices(result.events));
    this.hideHint();
    this.view?.setMessage(describeResult(before, this.state, result.events));
    this.playFeedback(before, this.state, result.events);
    this.checkRunEnd();
  }

  private playFeedback(before: GameState, after: GameState, events: GameEvent[]): void {
    const revealed = events.find((event) => event.type === 'revealed');
    if (revealed?.type === 'revealed' && revealed.indices.length > 0) {
      sound.play('flip');
    }

    const fought = events.find((event) => event.type === 'fought');
    if (fought?.type === 'fought') {
      if (fought.bossDamage !== undefined) {
        sound.play('bossHit');
        this.view?.playBossHit();
      } else {
        sound.play('hit');
        if (fought.damage > 0) this.view?.playDamage();
      }
      if (fought.damage > 0) {
        this.view?.showFloatingText(`−${fought.damage} ❤️`, 'hp', 'negative');
      }
      if (fought.absorbed > 0) {
        this.view?.showFloatingText(`−${fought.absorbed} 🛡️`, 'shield', 'negative');
      }
    }

    const enraged = events.find((event) => event.type === 'hydraEnraged');
    if (enraged?.type === 'hydraEnraged') {
      sound.play('enrage');
      this.view?.playHydraEnrage();
      this.view?.showFloatingText(`Heads ${enraged.power}`, 'level', 'level');
    }

    if (events.some((event) => event.type === 'hydraHeadsCleared')) {
      sound.play('enrage');
      this.view?.playHydraEnrage();
    }

    const awake = events.find((event) => event.type === 'awakeDamage');
    if (awake?.type === 'awakeDamage') {
      if (awake.damage > 0) {
        this.view?.showFloatingText(`−${awake.damage} ❤️`, 'hp', 'negative');
      }
      if (awake.absorbed > 0) {
        this.view?.showFloatingText(`−${awake.absorbed} 🛡️`, 'shield', 'negative');
      }
    }

    const collected = events.find((event) => event.type === 'collected');
    if (collected?.type === 'collected') {
      sound.play('pickup');
      switch (collected.item) {
        case 'gold':
          this.view?.showFloatingText(`+${collected.amount ?? 0} 💰`, 'gold', 'gold');
          break;
        case 'potion': {
          const healed = after.player.hp - before.player.hp;
          if (healed > 0) {
            this.view?.playHeal();
            this.view?.showFloatingText(`+${healed} ❤️`, 'hp', 'positive');
          }
          break;
        }
        case 'shield': {
          const gained = after.player.shield - before.player.shield;
          if (gained > 0) {
            this.view?.playHeal();
            this.view?.showFloatingText(`+${gained} 🛡️`, 'shield', 'positive');
          } else {
            this.view?.showFloatingText(`+${collected.amount ?? 3} 💰`, 'gold', 'gold');
          }
          break;
        }
        case 'heart': {
          const gained = after.player.maxHp - before.player.maxHp;
          this.view?.playHeal();
          this.view?.showFloatingText(`+${gained} ❤️`, 'hp', 'positive');
          break;
        }
        case 'scroll':
          this.view?.showFloatingText('+1 📜', 'scroll', 'positive');
          break;
        case 'chest':
          break;
      }
    }

    if (events.some((event) => event.type === 'levelUp')) {
      sound.play('levelup');
      this.view?.playLevelUp();
      this.view?.showFloatingText('Level up!', 'level', 'level');
    }

    if (events.some((event) => event.type === 'chestAppeared')) {
      if (fought?.type === 'fought' && fought.monster === 'hydraBody') {
        sound.play('hydraDeath');
        this.view?.playVictoryMoment('hydra');
      } else {
        sound.play('dragon');
        this.view?.playVictoryMoment('dragon');
      }
    }

    if (events.some((event) => event.type === 'won')) {
      sound.play('victory');
      this.view?.playVictoryMoment('chest');
    }

    if (events.some((event) => event.type === 'died')) {
      sound.play('death');
    }
  }

  private describeNoop(index: number): void {
    const tile = this.state.tiles[index];
    if (!tile) return;

    if (tile.mark !== null) {
      this.view?.setMessage('Marked tiles are protected — clear the mark first.');
    } else if (tile.content.kind === 'item' && tile.content.collected) {
      this.view?.setMessage('Already collected.');
    } else if (tile.content.kind === 'monster' && !tile.content.alive) {
      this.view?.setMessage('Already defeated.');
    } else if (
      tile.content.kind === 'item' &&
      tile.content.item === 'potion' &&
      this.state.player.hp >= this.state.player.maxHp
    ) {
      this.view?.setMessage('Already at full health');
    } else if (
      tile.content.kind === 'item' &&
      tile.content.item === 'scroll' &&
      this.state.player.scrolls >= scrollCarryCap(this.state.difficulty) &&
      !hasShopLater(this.state.difficulty, this.state.floor)
    ) {
      this.view?.setMessage('Scroll cap reached — no shop left to spend gold on.');
    } else if (
      tile.content.kind === 'monster' &&
      tile.content.monster === 'hydraBody' &&
      hydraHeadsAlive(this.state.tiles) > 0
    ) {
      this.view?.setMessage('Its heads protect it.');
    } else if (tile.revealed) {
      this.view?.setMessage('');
    }
  }

  private requestMark(index: number): void {
    if (this.state.status !== 'playing' && this.state.status !== 'awaitingFirstTap') return;

    const tile = this.state.tiles[index];
    if (!tile || tile.revealed) {
      this.view?.setMessage('Revealed tiles cannot be marked.');
      return;
    }

    const anchor = this.view?.tileAt(index);
    if (!anchor) return;

    openMarkPicker({
      anchor,
      current: tile.mark,
      monsters: this.floorMonsterTypes(),
      onSelect: (mark) => this.applyMark(index, mark),
    });
  }

  private floorMonsterTypes(): MarkPickerMonster[] {
    const ids = new Set(
      getFloorConfigForDifficulty(this.state.difficulty, this.state.floor).monsters.map(
        (entry) => entry.id,
      ),
    );
    return [...ids]
      .sort(
        (a, b) => monsterPower(a, this.state.difficulty) - monsterPower(b, this.state.difficulty),
      )
      .map((monster) => {
        const base = monsterPower(monster, this.state.difficulty);
        return {
          monster,
          power: currentMonsterPower(
            this.state.tiles,
            monster,
            this.state.difficulty,
            relicPowerBonusFor(this.state.relics, base),
          ),
          sprite: MONSTER_SPRITES[monster],
          name: MONSTERS[monster].name,
        };
      });
  }

  private applyMark(index: number, mark: TileMark | null): void {
    const before = this.state;
    const result = setMark(before, index, mark);

    if (result.state === before) {
      if (before.tiles[index]?.revealed) {
        this.view?.setMessage('Revealed tiles cannot be marked.');
      }
      return;
    }

    this.state = result.state;
    saveRun(this.state);
    this.render();

    if (mark === null) {
      this.view?.setMessage('Mark cleared.');
    } else if (mark === 'unknown') {
      this.view?.setMessage('Marked as unknown.');
    } else {
      const definition = MONSTERS[mark];
      const base = monsterPower(mark, this.state.difficulty);
      const power = currentMonsterPower(
        this.state.tiles,
        mark,
        this.state.difficulty,
        relicPowerBonusFor(this.state.relics, base),
      );
      this.view?.setMessage(`Marked as ${definition.name} (power ${power}).`);
    }
  }

  private applyMarkPower(index: number, power: number): void {
    const type = this.floorMonsterTypes().find((entry) => entry.power === power);
    if (!type) return;
    this.applyMark(index, type.monster);
  }

  private toggleFlagMode(): void {
    if (this.state.status !== 'playing' && this.state.status !== 'awaitingFirstTap') return;
    this.flagMode = !this.flagMode;
    if (this.flagMode) this.scrollMode = false;
    this.render();
    this.view?.setMessage(
      this.flagMode ? 'Flag mode on — tap a tile to choose a mark.' : 'Flag mode off.',
    );
  }

  private openSettingsMenu(): void {
    if (this.state.status !== 'playing' && this.state.status !== 'awaitingFirstTap') return;

    openSettings({
      assist: this.assist,
      sound: this.soundEnabled,
      motion: this.motion,
      onToggleAssist: (enabled) => this.setAssist(enabled),
      onToggleSound: (enabled) => this.setSound(enabled),
      onChangeMotion: (motion) => this.setMotion(motion),
      onHowToPlay: () => openHowToPlay(),
      onNewRun: () => this.promptNewRun(),
      onQuitToTitle: () => this.promptQuitToTitle(),
    });
  }

  private setAssist(enabled: boolean): void {
    this.assist = enabled;
    setAssistEnabled(enabled);
    this.render();
  }

  private setSound(enabled: boolean): void {
    this.soundEnabled = enabled;
    setSoundEnabled(enabled);
    sound.setEnabled(enabled);
    if (enabled) sound.unlock();
  }

  private setMotion(motion: MotionSetting): void {
    this.motion = motion;
    setMotionSetting(motion);
    applyMotionPreference(motion);
  }

  private toggleScrollMode(): void {
    if (this.state.status !== 'playing') {
      this.view?.setMessage('Tap a tile to open the floor first.');
      return;
    }
    if (!this.scrollMode && this.state.player.scrolls <= 0) {
      this.view?.setMessage('No scrolls left — find one on the floor.');
      return;
    }

    this.scrollMode = !this.scrollMode;
    if (this.scrollMode) this.flagMode = false;
    this.render();
    this.view?.setMessage(
      this.scrollMode
        ? 'Scroll ready — tap a tile to reveal the 3×3 around it.'
        : 'Scroll cancelled.',
    );
  }

  private applyScroll(index: number): void {
    const before = this.state;

    if (before.player.scrolls <= 0) {
      this.scrollMode = false;
      this.render();
      this.view?.setMessage('No scrolls left.');
      return;
    }

    const result = useScroll(before, index);

    if (result.state === before) {
      // Nothing hidden in the area: keep targeting so another tile can be chosen.
      this.view?.setMessage('Nothing hidden there');
      return;
    }

    this.state = result.state;
    this.scrollMode = false;
    saveRun(this.state);
    const revealed = revealedIndices(result.events);
    this.render(revealed);
    sound.play('scroll');

    const count = revealed.length;
    this.view?.setMessage(
      count > 0 ? `The scroll reveals ${count} tiles.` : 'Nothing new in that area.',
    );
  }

  private promptDescend(): void {
    const nextFloor = this.state.floor + 1;
    const cleared = isFloorCleared(this.state.tiles);
    const canEarnClearBonus =
      hasShopLater(this.state.difficulty, this.state.floor) &&
      !hasRelic(this.state.relics, 'treasureMap');

    showConfirm({
      title: `Descend to floor ${nextFloor}?`,
      body:
        cleared && canEarnClearBonus
          ? `Floor cleared! +${scaleGold(CLEAR_BONUS_GOLD, this.state.difficulty)} gold.`
          : `Leave floor ${this.state.floor} and go deeper.`,
      confirmLabel: 'Descend',
      cancelLabel: 'Stay',
      onConfirm: () => this.doDescend(),
    });
  }

  private doDescend(): void {
    const before = this.state;
    const result = descend(before);
    if (result.state === before) return;

    this.state = result.state;
    this.flagMode = false;
    this.scrollMode = false;
    saveRun(this.state);
    this.render();
    this.openShop();
  }

  private openShop(): void {
    if (this.state.relicChoice) {
      const choice = this.state.relicChoice;
      showRelicChoice({
        floor: choice.floor,
        offers: choice.offers,
        onChoose: (relic) => {
          const before = this.state;
          const result = chooseRelic(before, relic);
          if (result.state !== before) {
            this.state = result.state;
            saveRun(this.state);
            sound.play('levelup');
            if (relic) {
              this.view?.setMessage(`Relic chosen: ${RELICS[relic].name}.`);
            }
          }
          this.openShop();
        },
      });
      return;
    }

    showShop({
      state: this.state,
      onBuy: (offerId) => {
        const before = this.state;
        const result = buy(before, offerId);
        this.state = result.state;
        if (this.state !== before) {
          saveRun(this.state);
          sound.play('buy');
        }
        return this.state;
      },
      onContinue: () => this.finishShop(),
    });
  }

  private finishShop(): void {
    const before = this.state;
    const result = leaveShop(before);
    if (result.state === before) return;

    this.state = result.state;
    this.flagMode = false;
    this.scrollMode = false;
    saveRun(this.state);
    this.render();
    this.view?.setHintVisible(this.hintShown);
    this.view?.setMessage(`Floor ${this.state.floor}. Tap a tile to begin.`);
  }

  private promptNewRun(): void {
    const hasSave = this.view !== null || this.savedRun !== null;
    if (!hasSave) {
      this.startRun();
      return;
    }

    showConfirm({
      title: 'Start a new run?',
      body: 'Your saved run will be lost.',
      confirmLabel: 'New run',
      cancelLabel: 'Keep playing',
      onConfirm: () => this.startRun(),
    });
  }

  private promptQuitToTitle(): void {
    showConfirm({
      title: 'Quit to the title screen?',
      body: 'Your progress is saved. You can Continue from the title.',
      confirmLabel: 'Quit',
      cancelLabel: 'Keep playing',
      onConfirm: () => {
        saveRun(this.state);
        this.showTitleScreen();
      },
    });
  }

  private checkRunEnd(immediate = false): void {
    if (this.runEnded) return;
    if (this.state.status !== 'dead' && this.state.status !== 'won') return;

    this.runEnded = true;

    if (!this.state.resultRecorded) {
      recordRun(this.state, this.state.status === 'won');
      const rewarded = recordMetaRun(this.state, this.state.status === 'won');
      this.meta = rewarded.meta;
      this.state = {
        ...this.state,
        resultRecorded: true,
        runSummary: rewarded.summary,
      };
      saveRun(this.state);
    } else {
      this.meta = readMeta();
    }
    this.best = readBestResult(this.state.difficulty);
    this.unlocks = readUnlocks();

    const options = {
      onRestart: () => this.startRun(),
      onTitle: () => this.finishRunToTitle(),
      summary: this.state.runSummary,
    };
    if (this.state.status === 'dead') {
      showGameOver(this.state, options);
      return;
    }

    if (immediate) {
      showVictory(this.state, options);
      return;
    }

    // Give the Dragon/chest moment a beat before the result screen covers it.
    this.endTimer = window.setTimeout(() => {
      this.endTimer = null;
      if (this.state.status === 'won') showVictory(this.state, options);
    }, 900);
  }

  /** A finished run's end screen has been dismissed; drop its Continue save. */
  private finishRunToTitle(): void {
    clearRun();
    this.savedRun = null;
    this.showTitleScreen();
  }
}

const app = document.querySelector<HTMLDivElement>('#app');
if (!app) throw new Error('Missing #app root element.');
new Game(app);
installPwaUpdatePrompt();

/**
 * While the game screen is mounted there is no copyable text, and the mark
 * picker/HUD live outside the board. Block the native context menu app-wide
 * (document level) so a right-click on a tile opens only our picker. A future
 * title/settings screen without `.game` keeps the normal browser menu.
 */
document.addEventListener('contextmenu', (event) => {
  if (document.querySelector('.game')) event.preventDefault();
});
