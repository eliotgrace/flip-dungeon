import { RELICS } from '../config';
import type { RelicId } from '../game/types';
import { guardGhostClicks } from './clickGuard';

export interface RelicChoiceOptions {
  floor: number;
  offers: RelicId[];
  onChoose: (relic: RelicId | null) => void;
}

/** Floor 3/6 reward overlay: one of three relics, or skip. */
export function showRelicChoice(options: RelicChoiceOptions): void {
  const overlay = document.createElement('div');
  overlay.className = 'overlay relic-choice-overlay';
  guardGhostClicks(overlay);

  const dialog = document.createElement('div');
  dialog.className = 'dialog relic-choice';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', 'relic-choice-title');
  dialog.innerHTML = `
    <h2 id="relic-choice-title">Floor ${options.floor} cleared — choose a relic</h2>
    <p class="relic-choice-sub">Relics last for this run. Pick one, or skip and keep your current kit.</p>
    <div class="relic-offers">
      ${options.offers
        .map((id) => {
          const relic = RELICS[id];
          return `
            <button type="button" class="relic-offer" data-relic="${id}" aria-label="${relic.name}: ${relic.description}">
              <span class="relic-offer-icon" aria-hidden="true">${relic.icon}</span>
              <span class="relic-offer-name">${relic.name}</span>
              <span class="relic-offer-desc">${relic.description}</span>
            </button>
          `;
        })
        .join('')}
    </div>
    <div class="dialog-actions">
      <button type="button" class="btn" data-skip>Skip</button>
    </div>
  `;
  overlay.appendChild(dialog);
  document.body.appendChild(overlay);

  const close = (relic: RelicId | null): void => {
    overlay.remove();
    options.onChoose(relic);
  };

  for (const button of dialog.querySelectorAll<HTMLButtonElement>('[data-relic]')) {
    button.addEventListener('click', () => {
      close(button.dataset.relic as RelicId);
    });
  }
  dialog.querySelector<HTMLButtonElement>('[data-skip]')?.addEventListener('click', () => {
    close(null);
  });
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) close(null);
  });
  dialog.querySelector<HTMLButtonElement>('[data-relic]')?.focus();
}
