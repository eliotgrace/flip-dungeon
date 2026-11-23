export type SoundName =
  | 'flip'
  | 'hit'
  | 'pickup'
  | 'levelup'
  | 'death'
  | 'victory'
  | 'dragon'
  | 'scroll'
  | 'buy'
  | 'bossHit'
  | 'enrage'
  | 'hydraDeath';

type AudioContextConstructor = new () => AudioContext;

interface AudioWindow extends Window {
  webkitAudioContext?: AudioContextConstructor;
}

interface ToneOptions {
  type?: OscillatorType;
  frequency: number;
  endFrequency?: number;
  duration: number;
  gain?: number;
  delay?: number;
}

/**
 * Tiny Web Audio sound engine. Everything is generated in code; there are no
 * audio files. The context is created lazily on the first user gesture so
 * browsers do not block it, and it is always safe to call in non-browser tests.
 */
class SoundEngine {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private enabled = true;
  private unlocked = false;

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.unlocked = false;
      void this.context?.suspend().catch(() => {});
    }
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  isUnlocked(): boolean {
    return this.unlocked;
  }

  /** Must be called from a user gesture (pointerdown/keydown) at least once. */
  unlock(): void {
    if (!this.enabled || this.unlocked) return;
    if (typeof window === 'undefined') return;

    const AudioCtor =
      window.AudioContext ?? (window as AudioWindow).webkitAudioContext ?? undefined;
    if (!AudioCtor) return;

    try {
      const context = this.context ?? new AudioCtor();
      if (!this.master) {
        const master = context.createGain();
        master.gain.value = 0.12;
        master.connect(context.destination);
        this.master = master;
      }
      if (context.state === 'suspended') void context.resume().catch(() => {});
      this.context = context;
      this.unlocked = true;
    } catch {
      // Audio is a progressive enhancement; never let it break the game.
    }
  }

  play(name: SoundName): void {
    if (!this.enabled || !this.unlocked) return;
    const context = this.context;
    const master = this.master;
    if (!context || !master) return;

    try {
      if (context.state === 'suspended') void context.resume().catch(() => {});
      switch (name) {
        case 'flip':
          this.tone(context, master, { frequency: 620, endFrequency: 880, duration: 0.07 });
          break;
        case 'hit':
          this.tone(context, master, {
            type: 'sawtooth',
            frequency: 190,
            endFrequency: 90,
            duration: 0.16,
            gain: 0.8,
          });
          this.tone(context, master, {
            type: 'square',
            frequency: 72,
            endFrequency: 48,
            duration: 0.18,
            gain: 0.55,
            delay: 0.01,
          });
          break;
        case 'pickup':
          this.tone(context, master, { frequency: 660, duration: 0.07 });
          this.tone(context, master, {
            frequency: 990,
            duration: 0.09,
            delay: 0.06,
          });
          break;
        case 'levelup':
          [523.25, 659.25, 783.99, 1046.5].forEach((frequency, index) => {
            this.tone(context, master, {
              type: 'triangle',
              frequency,
              duration: 0.18,
              gain: 0.7,
              delay: index * 0.09,
            });
          });
          break;
        case 'death':
          this.tone(context, master, {
            type: 'sawtooth',
            frequency: 260,
            endFrequency: 55,
            duration: 0.8,
            gain: 0.75,
          });
          break;
        case 'victory':
          [392, 523.25, 659.25, 783.99, 1046.5].forEach((frequency, index) => {
            this.tone(context, master, {
              type: 'triangle',
              frequency,
              duration: 0.28,
              gain: 0.7,
              delay: index * 0.12,
            });
          });
          break;
        case 'dragon':
          this.tone(context, master, {
            type: 'sawtooth',
            frequency: 110,
            endFrequency: 42,
            duration: 0.7,
            gain: 0.9,
          });
          this.tone(context, master, {
            type: 'square',
            frequency: 55,
            endFrequency: 30,
            duration: 0.75,
            gain: 0.5,
            delay: 0.04,
          });
          break;
        case 'scroll':
          this.tone(context, master, {
            type: 'sine',
            frequency: 420,
            endFrequency: 1200,
            duration: 0.18,
            gain: 0.55,
          });
          break;
        case 'buy':
          this.tone(context, master, { frequency: 880, duration: 0.05 });
          this.tone(context, master, { frequency: 1320, duration: 0.06, delay: 0.04 });
          break;
        case 'bossHit':
          this.tone(context, master, {
            type: 'sawtooth',
            frequency: 150,
            endFrequency: 55,
            duration: 0.24,
            gain: 0.9,
          });
          this.tone(context, master, {
            type: 'square',
            frequency: 80,
            endFrequency: 38,
            duration: 0.22,
            gain: 0.55,
            delay: 0.03,
          });
          this.tone(context, master, {
            type: 'triangle',
            frequency: 320,
            endFrequency: 180,
            duration: 0.1,
            gain: 0.35,
          });
          break;
        case 'enrage':
          this.tone(context, master, {
            type: 'sawtooth',
            frequency: 180,
            endFrequency: 360,
            duration: 0.28,
            gain: 0.55,
          });
          this.tone(context, master, {
            type: 'square',
            frequency: 110,
            endFrequency: 220,
            duration: 0.3,
            gain: 0.35,
            delay: 0.05,
          });
          break;
        case 'hydraDeath':
          this.tone(context, master, {
            type: 'sawtooth',
            frequency: 140,
            endFrequency: 30,
            duration: 0.9,
            gain: 0.9,
          });
          this.tone(context, master, {
            type: 'square',
            frequency: 70,
            endFrequency: 25,
            duration: 0.85,
            gain: 0.55,
            delay: 0.05,
          });
          [220, 180, 140].forEach((frequency, index) => {
            this.tone(context, master, {
              type: 'triangle',
              frequency,
              endFrequency: frequency / 2,
              duration: 0.18,
              gain: 0.5,
              delay: 0.08 + index * 0.12,
            });
          });
          break;
        default:
          break;
      }
    } catch {
      // Audio failures are non-fatal.
    }
  }

  private tone(context: AudioContext, master: GainNode, options: ToneOptions): void {
    const start = context.currentTime + (options.delay ?? 0);
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const peak = options.gain ?? 0.55;

    oscillator.type = options.type ?? 'sine';
    oscillator.frequency.setValueAtTime(options.frequency, start);
    if (options.endFrequency !== undefined) {
      oscillator.frequency.exponentialRampToValueAtTime(
        Math.max(1, options.endFrequency),
        start + options.duration,
      );
    }

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(peak, start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + options.duration);

    oscillator.connect(gain).connect(master);
    oscillator.start(start);
    oscillator.stop(start + options.duration + 0.02);
  }
}

export const sound = new SoundEngine();
