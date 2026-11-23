import { registerSW } from 'virtual:pwa-register';

let promptShown = false;

function showUpdatePrompt(onReload: () => void): void {
  if (promptShown) return;
  promptShown = true;

  const banner = document.createElement('div');
  banner.className = 'pwa-update';
  banner.setAttribute('role', 'status');
  banner.setAttribute('aria-live', 'polite');

  const reload = document.createElement('button');
  reload.type = 'button';
  reload.className = 'pwa-update-button';
  reload.textContent = 'Update available — tap to reload';
  reload.addEventListener('click', () => {
    reload.disabled = true;
    reload.textContent = 'Reloading…';
    onReload();
  });

  const dismiss = document.createElement('button');
  dismiss.type = 'button';
  dismiss.className = 'pwa-update-dismiss';
  dismiss.setAttribute('aria-label', 'Dismiss update prompt');
  dismiss.textContent = '×';
  dismiss.addEventListener('click', () => {
    banner.remove();
  });

  banner.append(reload, dismiss);
  document.body.appendChild(banner);
}

/**
 * Registers the production service worker and shows a deliberate update prompt
 * when a new build is waiting. The game is never swapped under the player
 * mid-run; they choose when to reload. In dev the virtual module is a no-op.
 */
export function installPwaUpdatePrompt(): void {
  if (import.meta.env.DEV) return;

  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      showUpdatePrompt(() => {
        void updateSW(true);
      });
    },
  });
}
