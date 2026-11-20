const SETTINGS_KEY = 'flipdungeon.settings';

export interface Settings {
  hintDismissed: boolean;
}

const DEFAULT_SETTINGS: Settings = { hintDismissed: false };

function readSettings(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };

    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return { ...DEFAULT_SETTINGS };

    const hintDismissed =
      'hintDismissed' in parsed && (parsed as { hintDismissed?: unknown }).hintDismissed === true;

    return { hintDismissed };
  } catch {
    // Storage can throw in private browsing or when disabled.
    return { ...DEFAULT_SETTINGS };
  }
}

function writeSettings(settings: Settings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Not fatal: the hint simply shows again next session.
  }
}

export function isHintDismissed(): boolean {
  return readSettings().hintDismissed;
}

export function dismissHint(): void {
  writeSettings({ ...readSettings(), hintDismissed: true });
}
