import { guardGhostClicks } from './clickGuard';

export interface SettingsOptions {
  assist: boolean;
  onToggleAssist: (enabled: boolean) => void;
  onNewRun: () => void;
  onQuitToTitle: () => void;
}

/** Small in-game settings menu (⚙️). M3 keeps the assist toggle here. */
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
      <span class="settings-text">
        <span class="settings-name">Remaining-power assist</span>
        <span class="settings-detail">Subtract revealed monsters and your marks from the numbers.</span>
      </span>
      <input type="checkbox" class="settings-toggle" data-assist ${options.assist ? 'checked' : ''} />
    </label>
    <div class="settings-actions">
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

  const toggle = dialog.querySelector<HTMLInputElement>('[data-assist]')!;
  toggle.addEventListener('change', () => options.onToggleAssist(toggle.checked));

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

  toggle.focus();
}
