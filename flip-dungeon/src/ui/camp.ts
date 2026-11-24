import {
  ACHIEVEMENTS,
  ACHIEVEMENT_ORDER,
  CLASSES,
  CLASS_ORDER,
  RELICS,
  RELIC_ORDER,
} from '../config';
import { hasAffordableUnlock } from '../game/meta';
import type { ClassId, MetaState, RelicId } from '../game/types';
import { guardGhostClicks } from './clickGuard';
import { showConfirm } from './screens';

type CampTab = 'relics' | 'classes' | 'achievements';

export interface CampOptions {
  meta: MetaState;
  onUnlockRelic: (id: RelicId) => MetaState;
  onUnlockClass: (id: ClassId) => MetaState;
  onClose: () => void;
}

/** Camp: persistent gem spending and the achievement list. */
export function showCamp(options: CampOptions): void {
  const overlay = document.createElement('div');
  overlay.className = 'overlay camp-overlay';
  guardGhostClicks(overlay);

  const dialog = document.createElement('div');
  dialog.className = 'dialog camp-dialog';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', 'camp-title');
  overlay.appendChild(dialog);
  document.body.appendChild(overlay);

  let meta = options.meta;
  let tab: CampTab = 'relics';

  const close = (): void => {
    overlay.remove();
    options.onClose();
  };

  const unlock = (kind: 'relic' | 'class', id: RelicId | ClassId): void => {
    const definition = kind === 'relic' ? RELICS[id as RelicId] : CLASSES[id as ClassId];
    showConfirm({
      title: `Unlock ${definition.name}?`,
      body: `Spend ${definition.cost} 💎? You have ${meta.gems}. This is permanent.`,
      confirmLabel: 'Unlock',
      cancelLabel: 'Not yet',
      onConfirm: () => {
        meta =
          kind === 'relic'
            ? options.onUnlockRelic(id as RelicId)
            : options.onUnlockClass(id as ClassId);
        render();
      },
    });
  };

  const renderTabs = (): string =>
    (
      [
        ['relics', 'Relics'],
        ['classes', 'Classes'],
        ['achievements', 'Achievements'],
      ] as const
    )
      .map(
        ([id, label]) =>
          `<button type="button" class="camp-tab${tab === id ? ' is-active' : ''}" data-tab="${id}" aria-pressed="${tab === id}">${label}</button>`,
      )
      .join('');

  const relicCards = (): string =>
    RELIC_ORDER.map((id) => {
      const relic = RELICS[id];
      const unlocked = meta.unlockedRelics.includes(id);
      const affordable = meta.gems >= relic.cost;
      const action = unlocked
        ? '<span class="camp-owned">Unlocked</span>'
        : relic.cost === 0
          ? '<span class="camp-owned">Free</span>'
          : `<button type="button" class="btn camp-unlock" data-unlock-relic="${id}" ${affordable ? '' : 'disabled'}>Unlock ${relic.cost} 💎</button>`;
      return `
        <article class="camp-item${unlocked ? ' is-unlocked' : ''}">
          <span class="camp-icon" aria-hidden="true">${relic.icon}</span>
          <span class="camp-copy">
            <strong>${relic.name}</strong>
            <span>${relic.description}</span>
          </span>
          ${action}
        </article>
      `;
    }).join('');

  const classCards = (): string =>
    CLASS_ORDER.map((id) => {
      const cls = CLASSES[id];
      const unlocked = meta.unlockedClasses.includes(id);
      const affordable = meta.gems >= cls.cost;
      const action = unlocked
        ? '<span class="camp-owned">Unlocked</span>'
        : cls.cost === 0
          ? '<span class="camp-owned">Free</span>'
          : `<button type="button" class="btn camp-unlock" data-unlock-class="${id}" ${affordable ? '' : 'disabled'}>Unlock ${cls.cost} 💎</button>`;
      return `
        <article class="camp-item${unlocked ? ' is-unlocked' : ''}">
          <span class="camp-icon" aria-hidden="true">${cls.icon}</span>
          <span class="camp-copy">
            <strong>${cls.name}</strong>
            <span>${cls.description}</span>
          </span>
          ${action}
        </article>
      `;
    }).join('');

  const achievementCards = (): string =>
    ACHIEVEMENT_ORDER.map((id) => {
      const achievement = ACHIEVEMENTS[id];
      const earned = meta.achievements.includes(id);
      return `
        <article class="camp-item achievement${earned ? ' is-unlocked' : ''}">
          <span class="camp-icon" aria-hidden="true">${achievement.icon}</span>
          <span class="camp-copy">
            <strong>${achievement.name}</strong>
            <span>${achievement.description}</span>
          </span>
          <span class="camp-reward">${earned ? 'Earned' : `+${achievement.reward} 💎`}</span>
        </article>
      `;
    }).join('');

  const render = (): void => {
    const hint = hasAffordableUnlock(meta)
      ? '<p class="camp-affordable">New unlock affordable!</p>'
      : '';
    dialog.innerHTML = `
      <div class="camp-head">
        <h2 id="camp-title">⛺ Camp</h2>
        <span class="camp-gems">💎 ${meta.gems}</span>
      </div>
      ${hint}
      <div class="camp-tabs" role="tablist" aria-label="Camp sections">${renderTabs()}</div>
      <div class="camp-list" role="tabpanel">
        ${tab === 'relics' ? relicCards() : tab === 'classes' ? classCards() : achievementCards()}
      </div>
      <div class="dialog-actions">
        <button type="button" class="btn btn-primary" data-camp-close>Back to title</button>
      </div>
    `;

    for (const button of dialog.querySelectorAll<HTMLButtonElement>('[data-tab]')) {
      button.addEventListener('click', () => {
        tab = button.dataset.tab as CampTab;
        render();
      });
    }
    for (const button of dialog.querySelectorAll<HTMLButtonElement>('[data-unlock-relic]')) {
      button.addEventListener('click', () => {
        const id = button.dataset.unlockRelic as RelicId | undefined;
        if (id) unlock('relic', id);
      });
    }
    for (const button of dialog.querySelectorAll<HTMLButtonElement>('[data-unlock-class]')) {
      button.addEventListener('click', () => {
        const id = button.dataset.unlockClass as ClassId | undefined;
        if (id) unlock('class', id);
      });
    }
    dialog.querySelector<HTMLButtonElement>('[data-camp-close]')?.addEventListener('click', close);
    dialog.querySelector<HTMLButtonElement>('.camp-tab.is-active')?.focus();
  };

  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) close();
  });
  render();
}
