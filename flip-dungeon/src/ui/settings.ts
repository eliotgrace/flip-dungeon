import type { MotionSetting } from '../storage';
import { guardGhostClicks } from './clickGuard';

export interface SettingsOptions {
  assist: boolean;
  sound: boolean;
  motion: MotionSetting;
  onToggleAssist: (enabled: boolean) => void;
  onToggleSound: (enabled: boolean) => void;
  onChangeMotion: (motion: MotionSetting) => void;
  onHowToPlay: () => void;
  onNewRun: () => void;
  onQuitToTitle: () => void;
}

/** Small in-game settings menu. */
export function openSettings(options: SettingsOptions): void {
  const overlay = document.createElement('div');
  overlay.className = 'overlay settings-overlay';

  const dialog = document.createElement('div');
  dialog.className = 'dialog settings';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', 'settings-title');
  dialog.innerHTML = `
    <h2 id="settings-title">Settings</h2>
    <label class="settings-row">
      <span class="settings-copy">
        <span class="settings-name">Remaining-power assist</span>
        <span class="settings-detail">Subtract monsters and marks from nearby numbers.</span>
      </span>
      <input class="settings-check" type="checkbox" data-assist ${options.assist ? 'checked' : ''} />
    </label>
    <label class="settings-row">
      <span class="settings-copy">
        <span class="settings-name">Sound effects</span>
        <span class="settings-detail">Generated blips for flips, hits, loot and victories.</span>
      </span>
      <input class="settings-check" type="checkbox" data-sound ${options.sound ? 'checked' : ''} />
    </label>
    <label class="settings-row settings-row--select">
      <span class="settings-copy">
        <span class="settings-name">Motion</span>
        <span class="settings-detail">Follow the device, or reduce/allow animations.</span>
      </span>
      <select class="settings-select" data-motion aria-label="Motion preference">
        <option value="system" ${options.motion === 'system' ? 'selected' : ''}>System</option>
        <option value="reduce" ${options.motion === 'reduce' ? 'selected' : ''}>Reduced</option>
        <option value="full" ${options.motion === 'full' ? 'selected' : ''}>Full</option>
      </select>
    </label>
    <div class="settings-actions">
      <button type="button" class="btn" data-how-to-play>How to play</button>
      <button type="button" class="btn" data-new-run>↻ New run</button>
      <button type="button" class="btn" data-quit-title>Quit to title</button>
    </div>
    <div class="dialog-actions">
      <button type="button" class="btn btn-primary" data-close>Close</button>
    </div>
  `;

  overlay.appendChild(dialog);
  guardGhostClicks(overlay);
  document.body.appendChild(overlay);

  const close = (): void => {
    overlay.remove();
    document.removeEventListener('keydown', onKeyDown);
  };

  function onKeyDown(event: KeyboardEvent): void {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    close();
  }

  const assist = dialog.querySelector<HTMLInputElement>('[data-assist]');
  assist?.addEventListener('change', () => options.onToggleAssist(assist.checked));

  const sound = dialog.querySelector<HTMLInputElement>('[data-sound]');
  sound?.addEventListener('change', () => options.onToggleSound(sound.checked));

  const motion = dialog.querySelector<HTMLSelectElement>('[data-motion]');
  motion?.addEventListener('change', () => {
    const value = motion.value;
    if (value === 'system' || value === 'reduce' || value === 'full') {
      options.onChangeMotion(value);
    }
  });

  dialog.querySelector<HTMLButtonElement>('[data-how-to-play]')?.addEventListener('click', () => {
    close();
    options.onHowToPlay();
  });
  dialog.querySelector<HTMLButtonElement>('[data-new-run]')?.addEventListener('click', () => {
    close();
    options.onNewRun();
  });
  dialog.querySelector<HTMLButtonElement>('[data-quit-title]')?.addEventListener('click', () => {
    close();
    options.onQuitToTitle();
  });
  dialog.querySelector<HTMLButtonElement>('[data-close]')?.addEventListener('click', close);
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) close();
  });
  document.addEventListener('keydown', onKeyDown);

  assist?.focus();
}
