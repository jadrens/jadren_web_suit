// Tiny Web Audio synth for cognitive-training feedback sounds.
// No audio assets: every cue is a short enveloped oscillator note.

type Wave = OscillatorType;

let ctx: AudioContext | null = null;

function getContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const Ctor = window.AudioContext
      ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    try { ctx = new Ctor(); } catch { return null; }
  }
  // Browsers start the context suspended until a user gesture; resume is a no-op otherwise.
  if (ctx.state === "suspended") void ctx.resume().catch(() => {});
  return ctx;
}

/** Call from a user gesture (e.g. Start button) so later timer-driven cues are allowed to play. */
export function unlockAudio(): void {
  getContext();
}

function note(freq: number, startOffset: number, duration: number, wave: Wave = "sine", volume = 0.18): void {
  const ac = getContext();
  if (!ac) return;
  const t0 = ac.currentTime + startOffset;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = wave;
  osc.frequency.setValueAtTime(freq, t0);
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(volume, t0 + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  osc.connect(gain).connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + duration + 0.02);
}

export const sfx = {
  /** Sequence cell lights up. Same pitch for every cell so audio gives no positional hint. */
  flash: () => note(660, 0, 0.16, "sine", 0.14),
  /** Recall phase begins. */
  go: () => { note(523.25, 0, 0.09, "triangle", 0.12); note(784, 0.08, 0.12, "triangle", 0.12); },
  /** Cell selected; pitch climbs gently with tap order. */
  select: (order: number) => note(440 * Math.pow(2, Math.min(order, 12) / 12), 0, 0.09, "triangle", 0.16),
  /** Cell deselected. */
  deselect: () => { note(392, 0, 0.07, "triangle", 0.12); note(294, 0.06, 0.09, "triangle", 0.1); },
  /** Round correct: rising major arpeggio. */
  correct: () => [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => note(f, i * 0.07, 0.22, "sine", 0.15)),
  /** Round wrong: low falling pair. */
  wrong: () => { note(233.08, 0, 0.18, "sawtooth", 0.07); note(174.61, 0.14, 0.3, "sawtooth", 0.07); },
};
