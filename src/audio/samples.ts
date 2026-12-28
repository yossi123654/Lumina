// The acoustic instruments, computed rather than recorded: each note is built from the
// way its strings, air or steel vibrate. Slow, so it runs beside the page, in a worker.

export const SAMPLES = ["piano", "harp", "guitar", "handpan", "violin", "flute", "choir"] as const;
export type SampleName = (typeof SAMPLES)[number];

export const RATE = 44100;

/** The notes that are built; those between are played a little faster or slower. */
const RANGE: Record<SampleName, [number, number, number]> = {
  piano: [36, 96, 6],
  harp: [36, 96, 6],
  guitar: [36, 84, 6],
  handpan: [45, 81, 6],
  violin: [48, 96, 6],
  flute: [54, 96, 6],
  choir: [42, 84, 6],
};
export function rootsOf(name: SampleName): number[] {
  const [from, to, by] = RANGE[name];
  return Array.from({ length: (to - from) / by + 1 }, (_, i) => from + i * by);
}

/** One note to build. */
export interface Job {
  name: SampleName;
  midi: number;
}
export const jobs = (): Job[] => SAMPLES.flatMap((name) => rootsOf(name).map((midi) => ({ name, midi })));
/** The same jobs with one instrument's first. */
export const inOrder = (left: readonly Job[], first: SampleName) =>
  [...left].sort((a, b) => +(b.name === first) - +(a.name === first));

export interface Take {
  /** One channel, or two for a wide sound. */
  channels: Float32Array<ArrayBuffer>[];
  /** Goes round without a seam for as long as the finger holds it. */
  loop: boolean;
}

const TAU = Math.PI * 2;

/** The same "random" numbers each time, so that every start sounds alike. */
function dice(seed: number) {
  let s = seed * 2654435761;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Adds one tone that dies away: `tau` is the time to fall to about a third. */
function ring(out: Float32Array, f: number, amp: number, tau: number) {
  if (f > RATE * 0.45) return;
  const w = (TAU * f) / RATE;
  const r = Math.exp(-1 / (tau * RATE));
  const a = 2 * r * Math.cos(w);
  const b = r * r;
  let y1 = (-amp * Math.sin(w)) / r;
  let y2 = (-amp * Math.sin(2 * w)) / b;
  const n = Math.min(out.length, Math.ceil(tau * RATE * 8));
  for (let i = 0; i < n; i++) {
    const y = a * y1 - b * y2;
    out[i] += y;
    y2 = y1;
    y1 = y;
  }
}

/** The knock or pluck before the tone: a breath of dull noise. */
function knock(out: Float32Array, amp: number, seconds: number, dark: number, rand: () => number) {
  let low = 0;
  const n = Math.min(out.length, Math.ceil(seconds * RATE * 6));
  for (let i = 0; i < n; i++) {
    low += dark * (rand() * 2 - 1 - low);
    out[i] += low * amp * Math.exp(-i / (seconds * RATE)) * Math.min(1, i / 40);
  }
}

function finish(out: Float32Array<ArrayBuffer>): Take {
  let peak = 0;
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  const tail = Math.round(0.08 * RATE);
  for (let i = 0; i < out.length; i++) out[i] *= (0.95 / peak) * Math.min(1, (out.length - i) / tail);
  return { channels: [out], loop: false };
}

const space = (seconds: number) => new Float32Array(Math.round(seconds * RATE));
const peak = (f: number, at: number, wide: number) => 1 / (1 + ((f - at) / wide) ** 2);

function piano(f: number, rand: () => number): Take {
  const tau = 2.6 * (261 / f) ** 0.6;
  const out = space(Math.min(Math.max(tau * 2.6, 1.2), 5.5));
  // Stiff strings: the higher partials are sharper than a multiple of the first.
  const stiff = 0.00038 * (f / 261) ** 1.3;
  for (let n = 1; n <= 44; n++) {
    const p = n * f * Math.sqrt(1 + stiff * n * n);
    if (p > 15000) break;
    // The hammer strikes an eighth along, and its felt dulls the top.
    const amp = (0.12 + Math.abs(Math.sin((n * Math.PI) / 8))) * n ** -0.95 * Math.exp((-n * f) / 3300);
    const t = tau / (1 + 0.3 * (n - 1) ** 0.85);
    // Three strings to a note, never quite together: first loud and quick, then long.
    ring(out, p * (1 - 0.00022), amp * 0.62, t * 0.4);
    ring(out, p * (1 + 0.00025 * (0.6 + rand())), amp * 0.38, t * 1.35);
  }
  knock(out, 0.32, 0.007, 0.25, rand);
  ring(out, 88, 0.05, 0.035);
  return finish(out);
}

function harp(f: number, rand: () => number): Take {
  const tau = 2.3 * (196 / f) ** 0.6;
  const out = space(Math.min(Math.max(tau * 3, 1), 5));
  for (let n = 1; n <= 26; n++) {
    const p = n * f * Math.sqrt(1 + 0.00006 * n * n);
    if (p > 14000) break;
    const amp = (0.06 + Math.abs(Math.sin(n * Math.PI * 0.41))) * n ** -1.65;
    const t = tau / (1 + 0.2 * (n - 1));
    ring(out, p, amp * 0.7, t * 0.75);
    ring(out, p * 1.0004, amp * 0.3, t * 1.4);
  }
  knock(out, 0.1, 0.005, 0.35, rand);
  return finish(out);
}

function guitar(f: number, rand: () => number): Take {
  const tau = 2.1 * (110 / f) ** 0.5;
  const out = space(Math.min(Math.max(tau * 3, 1), 4.5));
  for (let n = 1; n <= 40; n++) {
    const p = n * f * Math.sqrt(1 + 0.00009 * n * n);
    if (p > 13000) break;
    // Plucked over the sound hole; the wooden body answers its own three notes.
    const body = 1 + 1.1 * peak(p, 108, 22) + 0.9 * peak(p, 215, 35) + 0.5 * peak(p, 400, 80);
    const amp = (0.05 + Math.abs(Math.sin(n * Math.PI * 0.19))) * n ** -1.05 * Math.exp((-n * f) / 3800) * body;
    const t = tau / (1 + 0.13 * (n - 1));
    ring(out, p * 0.9998, amp * 0.72, t * 0.6);
    ring(out, p * 1.0004, amp * 0.28, t * 1.5);
  }
  knock(out, 0.22, 0.004, 0.5, rand);
  ring(out, 108, 0.08, 0.05);
  return finish(out);
}

function handpan(f: number, rand: () => number): Take {
  const tau = 1.7 * (220 / f) ** 0.45;
  const out = space(Math.min(tau * 3.2, 5));
  // A dent in steel, tuned to its note, the octave and the fifth above that.
  for (const [ratio, amp, t] of [[1, 1, 1], [2, 0.52, 0.78], [3, 0.27, 0.5], [4.03, 0.07, 0.22], [5.2, 0.05, 0.12], [6.7, 0.03, 0.08]]) {
    ring(out, f * ratio, amp * 0.7, tau * t);
    ring(out, f * ratio * 1.0023, amp * 0.3, tau * t * 1.1);
  }
  ring(out, 95, 0.16, 0.045);
  knock(out, 0.12, 0.006, 0.12, rand);
  for (let i = 0; i < 180; i++) out[i] *= i / 180;
  return finish(out);
}

const LOOP_SECONDS = 3;
/** A pitch that fits the loop a whole number of times. */
const fit = (f: number) => Math.round(f * LOOP_SECONDS) / LOOP_SECONDS;

/** One turn of a steady tone, from the strength of each partial. */
function turn(f: number, strength: (p: number, n: number) => number, rand: () => number): Float32Array {
  const size = 4096;
  const t = new Float32Array(size + 1);
  const most = Math.min(70, Math.floor(15500 / f));
  for (let n = 1; n <= most; n++) {
    const a = strength(n * f, n);
    const phase = rand() * TAU;
    for (let i = 0; i <= size; i++) t[i] += a * Math.sin((TAU * n * i) / size + phase);
  }
  return t;
}

/** Plays a turn round and round, with a sway that also closes with the loop. */
function hold(outs: [Float32Array, number][], table: Float32Array, f: number, sway: number, cents: number, start: number) {
  const size = table.length - 1;
  const rate = fit(sway);
  const depth = (f * cents * 0.000578) / rate;
  for (let i = 0; i < outs[0][0].length; i++) {
    const t = i / RATE;
    let p = f * t + (depth * Math.sin(TAU * (rate * t + start))) / TAU + start;
    p = (p - Math.floor(p)) * size;
    const k = Math.floor(p);
    const v = table[k] + (table[k + 1] - table[k]) * (p - k);
    for (const [o, gain] of outs) o[i] += v * gain;
  }
}

/** Noise around a pitch. Run twice round, so that the end meets the start. */
function breath(out: Float32Array, at: number, q: number, amp: number, rand: () => number) {
  const w = (TAU * Math.min(at, 12000)) / RATE;
  const alpha = Math.sin(w) / (2 * q);
  const a0 = 1 + alpha;
  const b0 = alpha / a0;
  const a1 = (-2 * Math.cos(w)) / a0;
  const a2 = (1 - alpha) / a0;
  const noise = Float32Array.from(out, () => rand() * 2 - 1);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (const keep of [false, true])
    for (let i = 0; i < out.length; i++) {
      const y = b0 * (noise[i] - x2) - a1 * y1 - a2 * y2;
      x2 = x1;
      x1 = noise[i];
      y2 = y1;
      y1 = y;
      if (keep) out[i] += y * amp;
    }
}

function level(channels: Float32Array<ArrayBuffer>[]): Take {
  let sum = 0;
  for (const c of channels) for (const v of c) sum += v * v;
  const k = 0.22 / Math.sqrt(sum / (channels.length * channels[0].length));
  for (const c of channels) for (let i = 0; i < c.length; i++) c[i] *= k;
  return { channels, loop: true };
}

function violin(f: number, rand: () => number): Take {
  const [l, r] = [space(LOOP_SECONDS), space(LOOP_SECONDS)];
  // The bow gives every partial; the wood and the bridge choose among them.
  const wood = (p: number) =>
    (0.22 + 0.9 * peak(p, 285, 55) + peak(p, 470, 90) + 0.55 * peak(p, 950, 260) + 0.95 * peak(p, 2500, 850)) /
    (1 + (p / 5600) ** 4);
  const table = turn(f, (p, n) => wood(p) / n, rand);
  hold([[l, 0.6], [r, 0.6]], table, fit(f), 1, 0, 0);
  hold([[l, 0.42], [r, 0.12]], table, fit(f * 1.0021), 5.33, 7, 0.3);
  hold([[l, 0.12], [r, 0.42]], table, fit(f * 0.9978), 4.67, 7, 0.7);
  for (const c of [l, r]) breath(c, 3400, 0.8, 0.035, rand);
  return level([l, r]);
}

function flute(f: number, rand: () => number): Take {
  const out = space(LOOP_SECONDS);
  // Higher notes are purer.
  const pure = Math.min(Math.max((f - 250) / 1100, 0), 1);
  const parts = [1, 0.48 - 0.3 * pure, 0.25 - 0.19 * pure, 0.08 - 0.06 * pure, 0.045 - 0.04 * pure, 0.02 - 0.018 * pure];
  hold([[out, 1]], turn(f, (_, n) => parts[n - 1] ?? 0, rand), fit(f), 1, 0, 0);
  breath(out, f, 3, 0.12, rand);
  breath(out, f * 2.5 + 900, 0.7, 0.05, rand);
  return level([out]);
}

function choir(f: number, rand: () => number): Take {
  const [l, r] = [space(LOOP_SECONDS), space(LOOP_SECONDS)];
  // "Ah": where a throat and mouth, open, make a voice strong.
  const ah = (p: number) =>
    0.012 + peak(p, 690, 95) + 0.55 * peak(p, 1130, 120) + 0.13 * peak(p, 2650, 190) + 0.09 * peak(p, 3300, 260);
  for (let i = 0; i < 6; i++) {
    const size = 1 + (rand() - 0.5) * 0.09;
    const table = turn(f, (p, n) => ah(p * size) * n ** -0.75, rand);
    const own = fit(f * (1 + (i - 2.5) * 0.0013));
    const side = i / 5;
    hold([[l, 1 - side * 0.8], [r, 0.2 + side * 0.8]], table, own, 4.4 + rand() * 1.6, 14 + rand() * 10, rand());
  }
  for (const c of [l, r]) breath(c, 2200, 0.6, 0.05, rand);
  return level([l, r]);
}

const BUILD: Record<SampleName, (f: number, rand: () => number) => Take> = {
  piano, harp, guitar, handpan, violin, flute, choir,
};

export function build(name: SampleName, midi: number): Take {
  return BUILD[name](440 * 2 ** ((midi - 69) / 12), dice(midi * 7 + SAMPLES.indexOf(name) + 1));
}
