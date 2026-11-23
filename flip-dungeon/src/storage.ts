const SETTINGS_KEY = 'flipdungeon.settings';

export interface Settings {
  hintDismissed: boolean;
  remainingPowerAssist: boolean;
}

const DEFAULT_SETTINGS: Settings = {
  hintDismissed: false,
  remainingPowerAssist: false,
};

function readSettings(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };

    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return { ...DEFAULT_SETTINGS };

    const values = parsed as { hintDismissed?: unknown; remainingPowerAssist?: unknown };
    return {
      hintDismissed: values.hintDismissed === true,
      remainingPowerAssist: values.remainingPowerAssist === true,
    };
  } catch {
    // Storage can throw in private browsing or when disabled.
    return { ...DEFAULT_SETTINGS };
  }
}

function writeSettings(settings: Settings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Not fatal: the setting simply does not persist next session.
  }
}

export function isHintDismissed(): boolean {
  return readSettings().hintDismissed;
}

export function dismissHint(): void {
  writeSettings({ ...readSettings(), hintDismissed: true });
}

export function isAssistEnabled(): boolean {
  return readSettings().remainingPowerAssist;
}

export function setAssistEnabled(enabled: boolean): void {
  writeSettings({ ...readSettings(), remainingPowerAssist: enabled });
}
