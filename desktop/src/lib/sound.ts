import { soundEnabled } from "./preferences";

let context: AudioContext | null = null;

function audioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!context) {
    const AudioContextClass =
      window.AudioContext ??
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return null;
    context = new AudioContextClass();
  }
  if (context.state === "suspended") {
    context.resume().catch(() => undefined);
  }
  return context;
}

function tone(
  ctx: AudioContext,
  frequency: number,
  start: number,
  duration: number,
  volume = 0.025,
  type: OscillatorType = "sine",
): void {
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, start);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  oscillator.connect(gain);
  gain.connect(ctx.destination);
  oscillator.start(start);
  oscillator.stop(start + duration + 0.02);
}

export function playMessageSound(): void {
  if (!soundEnabled()) return;
  const ctx = audioContext();
  if (!ctx) return;
  const now = ctx.currentTime;
  tone(ctx, 740, now, 0.12, 0.02);
  tone(ctx, 988, now + 0.09, 0.16, 0.018);
}

export function playCallConnectedSound(): void {
  if (!soundEnabled()) return;
  const ctx = audioContext();
  if (!ctx) return;
  const now = ctx.currentTime;
  tone(ctx, 523.25, now, 0.16, 0.03);
  tone(ctx, 659.25, now + 0.14, 0.16, 0.028);
  tone(ctx, 783.99, now + 0.28, 0.26, 0.025);
}

export function playCallLeftSound(): void {
  if (!soundEnabled()) return;
  const ctx = audioContext();
  if (!ctx) return;
  const now = ctx.currentTime;
  tone(ctx, 440, now, 0.16, 0.025);
  tone(ctx, 330, now + 0.14, 0.25, 0.02);
}

export function startRingtone(): () => void {
  if (!soundEnabled()) return () => undefined;
  const ctx = audioContext();
  if (!ctx) return () => undefined;
  let stopped = false;
  let timeout: number | undefined;

  const ring = () => {
    if (stopped) return;
    const now = ctx.currentTime;
    tone(ctx, 659.25, now, 0.32, 0.035);
    tone(ctx, 783.99, now + 0.22, 0.4, 0.032);
    timeout = window.setTimeout(ring, 1800);
  };
  ring();

  return () => {
    stopped = true;
    if (timeout) window.clearTimeout(timeout);
  };
}
