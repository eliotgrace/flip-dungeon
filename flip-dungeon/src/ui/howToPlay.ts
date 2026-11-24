import { guardGhostClicks } from './clickGuard';

const STEPS = [
  {
    icon: '🔢',
    title: 'Read the numbers',
    body: 'A revealed number is the total power of monsters in the 8 surrounding tiles. Rat 1, Bat 2, Skeleton 3…',
  },
  {
    icon: '🚩',
    title: 'Mark what you deduce',
    body: 'Long-press or right-click a hidden tile to mark it. Marks protect against mis-taps and help you remember the danger.',
  },
  {
    icon: '⚔️',
    title: 'Fight or avoid',
    body: 'Fighting costs HP but earns XP. Level up for more max HP. Potions heal, shields absorb damage, and Scrolls of Sight reveal a 3×3 area safely.',
  },
  {
    icon: '🐉',
    title: 'Go deeper',
    body: 'Find the stairs to descend. Shop between floors when you can. On floor 10, bosses take several hits — the Dragon (Hard wakes it) or the Hydra (slay its heads first) — then open the chest to win.',
  },
  {
    icon: '💎',
    title: 'Earn gems, build Camp',
    body: 'Every run pays gems, win or lose. Spend them in Camp ⛺ on relics and classes; relics last for one run, classes change your whole playstyle.',
  },
] as const;

/** A short, click-guarded How to Play overlay used from the title and settings. */
export function openHowToPlay(): void {
  const overlay = document.createElement('div');
  overlay.className = 'overlay howto-overlay';
  guardGhostClicks(overlay);

  const dialog = document.createElement('div');
  dialog.className = 'dialog howto-dialog';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', 'howto-title');

  const title = document.createElement('h2');
  title.id = 'howto-title';
  title.textContent = 'How to play';

  const list = document.createElement('ol');
  list.className = 'howto-steps';
  for (const step of STEPS) {
    const item = document.createElement('li');
    item.innerHTML = `
      <span class="howto-step-icon" aria-hidden="true">${step.icon}</span>
      <span class="howto-step-copy">
        <strong>${step.title}</strong>
        <span>${step.body}</span>
      </span>
    `;
    list.appendChild(item);
  }

  const actions = document.createElement('div');
  actions.className = 'dialog-actions';
  const closeButton = document.createElement('button');
  closeButton.type = 'button';
  closeButton.className = 'btn btn-primary';
  closeButton.textContent = 'Got it';
  actions.appendChild(closeButton);

  dialog.append(title, list, actions);
  overlay.appendChild(dialog);
  document.body.appendChild(overlay);

  const close = (): void => {
    document.removeEventListener('keydown', onKeyDown, true);
    overlay.remove();
  };

  function onKeyDown(event: KeyboardEvent): void {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    close();
  }

  closeButton.addEventListener('click', close);
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) close();
  });
  document.addEventListener('keydown', onKeyDown, true);

  closeButton.focus();
}
