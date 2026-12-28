// A world is a look and a sound together: its colours, how its light moves,
// and the key, tempo and instruments you play in it.

import type { SampleName } from "./audio/samples.ts";

export type RGB = readonly [number, number, number];

export interface Sound {
  /** Played from a built note rather than from oscillators. */
  sample?: SampleName;
  /** Struck or plucked: a slide strikes each note anew instead of bending the first. */
  strike?: boolean;
  /** Bowed, blown or sung: higher on the screen is also louder. */
  swell?: boolean;
  /** Comes in once a note has been held for a while, in seconds. */
  vibrato?: { rate: number; cents: number; after: number };
  osc: readonly { type: OscillatorType; ratio?: number; detune?: number; gain: number }[];
  /** Bell and wood tones: a second oscillator bending the first. */
  fm?: { ratio: number; index: number; decay: number; sustain: number };
  attack: number;
  decay: number;
  sustain: number;
  release: number;
  /** Filter in Hz with the finger at the bottom and at the top of the screen. */
  cut: readonly [number, number];
  q?: number;
  /** How far the filter opens at the start of a note, as a multiple. */
  bite?: number;
  /** Seconds to slide to the next note. */
  glide: number;
  gain: number;
  verb: number;
  echo: number;
}

export interface Kit {
  /** Pitch of the skins, as a multiple. */
  tune: number;
  /** How long they ring, as a multiple. */
  ring: number;
  /** Hz where the noise of the snare, clap and hats sits. */
  bright: number;
  verb: number;
}

export interface World {
  id: string;
  name: string;
  bpm: number;
  /** MIDI note of the key, in the octave below middle C. */
  root: number;
  /** Notes under the finger. */
  scale: readonly number[];
  /** Seven notes the chords are stacked from. */
  mode: readonly number[];
  /** Chord of each of the four bars. */
  bars: readonly [number, number, number, number];
  /** Chords from left to right on the screen. */
  chordRow: readonly number[];
  melody: Sound;
  chords: Sound;
  bass: Sound;
  pad: Sound;
  kit: Kit;
  /** The backing's drums, sixteen steps to the bar. */
  beat: { kick: string; snare: string; hat: string };
  room: { seconds: number; dark: number };
  echo: { beats: number; feedback: number };
  /** Linear light, from the left of the screen to the right. */
  palette: readonly [RGB, RGB, RGB, RGB, RGB];
  /** Its button: the heart and the rim. */
  orb: readonly [string, string];
  light: {
    /** Dust circling the middle. */
    swirl: number;
    /** Dust drifting up, in screens a second. */
    drift: number;
    /** Light rising by itself, like heat. */
    rise: number;
    /** How fast a trail fades. */
    fade: number;
    /** How tightly trails curl. */
    curl: number;
    /** 1 when dust is born near the bottom. */
    low: number;
    /** How bright the dust is by itself. */
    dust: number;
  };
}

const AEOLIAN = [0, 2, 3, 5, 7, 8, 10] as const;
const IONIAN = [0, 2, 4, 5, 7, 9, 11] as const;
const FREYGISH = [0, 1, 4, 5, 7, 8, 10] as const;

export const WORLDS: readonly World[] = [
  {
    id: "space",
    name: "Space",
    bpm: 84,
    root: 57,
    scale: [0, 3, 5, 7, 10],
    mode: AEOLIAN,
    bars: [0, 5, 2, 6],
    chordRow: [0, 2, 3, 4, 5, 6, 7],
    melody: {
      osc: [
        { type: "sine", gain: 0.8 },
        { type: "sine", ratio: 2, detune: 5, gain: 0.22 },
      ],
      fm: { ratio: 3.01, index: 1.5, decay: 0.5, sustain: 0.12 },
      attack: 0.004, decay: 1.8, sustain: 0.28, release: 1.8,
      cut: [900, 10000], glide: 0.03, gain: 0.26, verb: 0.55, echo: 0.35,
    },
    chords: {
      osc: [
        { type: "sawtooth", detune: -7, gain: 0.3 },
        { type: "sawtooth", detune: 7, gain: 0.3 },
        { type: "sine", ratio: 0.5, gain: 0.3 },
      ],
      attack: 0.05, decay: 1.2, sustain: 0.7, release: 1.6,
      cut: [320, 3600], q: 1, bite: 1.6, glide: 0.06, gain: 0.16, verb: 0.5, echo: 0.12,
    },
    bass: {
      osc: [
        { type: "sine", gain: 0.9 },
        { type: "triangle", ratio: 2, gain: 0.22 },
      ],
      attack: 0.008, decay: 0.9, sustain: 0.6, release: 0.5,
      cut: [220, 1800], glide: 0.05, gain: 0.46, verb: 0.08, echo: 0,
    },
    pad: {
      osc: [
        { type: "sawtooth", detune: -9, gain: 0.25 },
        { type: "sawtooth", detune: 9, gain: 0.25 },
        { type: "triangle", ratio: 0.5, gain: 0.3 },
      ],
      attack: 0.7, decay: 1, sustain: 0.8, release: 2,
      cut: [500, 900], q: 0.6, glide: 0.1, gain: 0.085, verb: 0.7, echo: 0,
    },
    kit: { tune: 0.9, ring: 1.3, bright: 5200, verb: 0.35 },
    beat: { kick: "x.......x.......", snare: "............x...", hat: "..x...x...x...x." },
    room: { seconds: 3.4, dark: 0.55 },
    echo: { beats: 0.75, feedback: 0.45 },
    palette: [[0.03, 0.16, 1], [0.26, 0.03, 1], [0.9, 0.02, 0.6], [1, 0.13, 0.08], [1, 0.45, 0.03]],
    orb: ["#c9b5ff", "#4a22d6"],
    light: { swirl: 1, drift: 0, rise: 0, fade: 0.55, curl: 14, low: 0, dust: 1 },
  },
  {
    id: "ocean",
    name: "Ocean",
    bpm: 76,
    root: 50,
    scale: [0, 2, 4, 7, 9],
    mode: IONIAN,
    bars: [0, 5, 3, 4],
    chordRow: [0, 1, 2, 3, 4, 5, 7],
    melody: {
      osc: [{ type: "sine", gain: 0.95 }],
      fm: { ratio: 4, index: 0.9, decay: 0.09, sustain: 0.02 },
      attack: 0.003, decay: 0.9, sustain: 0.2, release: 1.3,
      cut: [700, 8000], glide: 0.035, gain: 0.34, verb: 0.6, echo: 0.28,
    },
    chords: {
      osc: [
        { type: "triangle", detune: -4, gain: 0.5 },
        { type: "sine", ratio: 2, detune: 4, gain: 0.2 },
      ],
      attack: 0.03, decay: 1.6, sustain: 0.55, release: 1.8,
      cut: [500, 5000], glide: 0.06, gain: 0.2, verb: 0.6, echo: 0.15,
    },
    bass: {
      osc: [{ type: "sine", gain: 1 }],
      fm: { ratio: 1, index: 0.5, decay: 0.25, sustain: 0.2 },
      attack: 0.01, decay: 1.1, sustain: 0.5, release: 0.6,
      cut: [240, 1500], glide: 0.06, gain: 0.46, verb: 0.12, echo: 0,
    },
    pad: {
      osc: [
        { type: "triangle", detune: -6, gain: 0.4 },
        { type: "triangle", detune: 6, gain: 0.4 },
      ],
      attack: 0.9, decay: 1, sustain: 0.85, release: 2.2,
      cut: [600, 1200], glide: 0.1, gain: 0.1, verb: 0.75, echo: 0,
    },
    kit: { tune: 1.15, ring: 0.9, bright: 3600, verb: 0.45 },
    beat: { kick: "x.........x.....", snare: "................", hat: "....x.......x..." },
    room: { seconds: 3.8, dark: 0.7 },
    echo: { beats: 1, feedback: 0.4 },
    palette: [[0.005, 0.12, 0.9], [0, 0.42, 0.75], [0, 0.75, 0.36], [0.28, 0.85, 0.06], [1, 0.2, 0.11]],
    orb: ["#4df5cb", "#0672c4"],
    light: { swirl: 0, drift: 0.018, rise: 0.04, fade: 0.42, curl: 7, low: 0, dust: 0.6 },
  },
  {
    id: "neon",
    name: "Neon",
    bpm: 112,
    root: 52,
    scale: [0, 3, 5, 7, 10],
    mode: AEOLIAN,
    bars: [0, 6, 5, 6],
    chordRow: [0, 2, 3, 4, 5, 6, 7],
    melody: {
      osc: [
        { type: "sawtooth", detune: -9, gain: 0.35 },
        { type: "sawtooth", detune: 9, gain: 0.35 },
        { type: "square", ratio: 0.5, gain: 0.16 },
      ],
      attack: 0.005, decay: 0.5, sustain: 0.6, release: 0.35,
      cut: [420, 7500], q: 4, bite: 2.4, glide: 0.04, gain: 0.19, verb: 0.25, echo: 0.4,
    },
    chords: {
      osc: [
        { type: "sawtooth", detune: -12, gain: 0.25 },
        { type: "sawtooth", gain: 0.25 },
        { type: "sawtooth", detune: 12, gain: 0.25 },
      ],
      attack: 0.006, decay: 0.45, sustain: 0.45, release: 0.4,
      cut: [350, 5200], q: 2, bite: 2.2, glide: 0.04, gain: 0.16, verb: 0.3, echo: 0.25,
    },
    bass: {
      osc: [
        { type: "sawtooth", gain: 0.45 },
        { type: "square", ratio: 0.5, gain: 0.35 },
      ],
      attack: 0.004, decay: 0.35, sustain: 0.55, release: 0.18,
      cut: [180, 1900], q: 5, bite: 2.8, glide: 0.03, gain: 0.34, verb: 0.03, echo: 0,
    },
    pad: {
      osc: [
        { type: "sawtooth", detune: -10, gain: 0.25 },
        { type: "sawtooth", detune: 10, gain: 0.25 },
      ],
      attack: 0.3, decay: 1, sustain: 0.8, release: 0.9,
      cut: [600, 1100], q: 1, glide: 0.1, gain: 0.075, verb: 0.45, echo: 0,
    },
    kit: { tune: 1, ring: 0.8, bright: 7000, verb: 0.14 },
    beat: { kick: "x...x...x...x...", snare: "....x.......x...", hat: "..x...x...x...x." },
    room: { seconds: 1.7, dark: 0.35 },
    echo: { beats: 0.75, feedback: 0.42 },
    palette: [[0, 0.62, 1], [0.03, 0.09, 1], [0.48, 0.01, 1], [1, 0.005, 0.35], [1, 0.26, 0.005]],
    orb: ["#ff2f9e", "#00a8ff"],
    light: { swirl: 0, drift: 0, rise: 0, fade: 0.95, curl: 20, low: 0, dust: 0.12 },
  },
  {
    id: "fire",
    name: "Fire",
    bpm: 96,
    root: 50,
    scale: FREYGISH,
    mode: FREYGISH,
    bars: [0, 1, 6, 0],
    chordRow: [0, 1, 3, 6, 7, 8, 10],
    melody: {
      osc: [
        { type: "sawtooth", gain: 0.42 },
        { type: "triangle", ratio: 2, detune: 3, gain: 0.26 },
      ],
      attack: 0.002, decay: 0.75, sustain: 0.2, release: 0.55,
      cut: [650, 6500], q: 2, bite: 3.5, glide: 0.045, gain: 0.3, verb: 0.35, echo: 0.24,
    },
    chords: {
      osc: [
        { type: "sawtooth", detune: -5, gain: 0.28 },
        { type: "triangle", detune: 5, gain: 0.4 },
      ],
      attack: 0.004, decay: 0.9, sustain: 0.35, release: 0.7,
      cut: [450, 4200], q: 1.4, bite: 2.4, glide: 0.05, gain: 0.2, verb: 0.35, echo: 0.12,
    },
    bass: {
      osc: [
        { type: "triangle", gain: 0.7 },
        { type: "sawtooth", detune: 4, gain: 0.2 },
      ],
      attack: 0.004, decay: 0.6, sustain: 0.45, release: 0.35,
      cut: [220, 1700], q: 2, bite: 2, glide: 0.05, gain: 0.42, verb: 0.06, echo: 0,
    },
    pad: {
      osc: [
        { type: "sawtooth", detune: -6, gain: 0.22 },
        { type: "triangle", detune: 6, gain: 0.36 },
      ],
      attack: 0.5, decay: 1, sustain: 0.8, release: 1.4,
      cut: [420, 850], q: 0.8, glide: 0.1, gain: 0.095, verb: 0.55, echo: 0,
    },
    kit: { tune: 1.05, ring: 1.05, bright: 4300, verb: 0.22 },
    beat: { kick: "x.....x.x.......", snare: "....x.....x.x...", hat: "x.x.x.x.x.x.x.x." },
    room: { seconds: 2.3, dark: 0.5 },
    echo: { beats: 0.5, feedback: 0.35 },
    palette: [[0.8, 0.005, 0.03], [1, 0.06, 0.003], [1, 0.18, 0.004], [1, 0.4, 0.02], [1, 0.62, 0.14]],
    orb: ["#ffb43a", "#f0350a"],
    light: { swirl: 0, drift: 0.07, rise: 0.75, fade: 0.8, curl: 16, low: 1, dust: 0.8 },
  },
];

/** The world's colour at a place across the screen, 0 left to 1 right. */
export function colourAt(palette: readonly RGB[], x: number): [number, number, number] {
  const p = Math.min(Math.max(x, 0), 1) * (palette.length - 1);
  const i = Math.min(Math.floor(p), palette.length - 2);
  const f = p - i;
  const [a, b] = [palette[i], palette[i + 1]];
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}
