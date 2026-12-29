import type { World } from "../worlds.ts";
import { bassRoot, chord, type Drum, notesFor, step } from "./scale.ts";

/** Sixteen steps to a bar, sixteen bars until the band has told its whole story. */
const STEPS = 16;
const FORM = 16;
/** Bars, counted from 0, that let the drums rest a little, roll, or go without the kick. */
const THIN = 4;
const FILLS = [7, 15];
const NO_KICK = 11;
/** The second half of a bar with a roll: tom, snare, or a rest. */
const FILL = "t.ts..ts";
/** Columns the sparkling notes are picked from, over the whole screen. */
const COLUMNS = 10;

/** One thing the band does. Lengths are in sixteenths; `level` is how loud, as a multiple. */
export type Event =
  | { kind: "pulse"; strength: number }
  | { kind: "drum"; drum: Drum; y: number; pan: number; level: number }
  | { kind: "pad"; notes: number[]; length: number }
  | { kind: "bass"; note: number; level: number; length: number }
  | { kind: "twinkle"; note: number; x: number; y: number; level: number; length: number };

/** Always the same number, 0 to 1, for the same place in the music and the same question. */
function chance(seed: number, place: number, question: number) {
  let h = seed ^ Math.imul(place + 1, 0x9e3779b1) ^ Math.imul(question + 1, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 16), 0x21f0aaad);
  h = Math.imul(h ^ (h >>> 15), 0x735a2d97);
  return ((h ^ (h >>> 15)) >>> 0) / 2 ** 32;
}

/** What the quiet band plays on one sixteenth of the song. Another seed gives another evening. */
export function plan(world: World, s: number, seed: number): Event[] {
  const bar = Math.floor(s / STEPS);
  return [
    ...drums(world, s, bar % FORM, seed),
    ...harmony(world, s % STEPS, bar),
    ...twinkle(world, s % STEPS, bar, seed),
  ];
}

function drums({ beat }: World, s: number, bar: number, seed: number): Event[] {
  const out: Event[] = [];
  const q = s % STEPS;
  const thin = bar < THIN;
  const fill = FILLS.includes(bar) && q >= STEPS / 2;
  // The loudest a hit may be is `most`; most of them stay a little under it.
  const hit = (drum: Drum, y: number, pan: number, most: number, question: number) =>
    out.push({ kind: "drum", drum, y, pan, level: most * (0.82 + 0.18 * chance(seed, s, question)) });

  if (beat.kick[q] === "x" && bar !== NO_KICK) {
    out.push({ kind: "pulse", strength: q === 0 ? 1 : 0.7 });
    hit("kick", 0.4, 0, 0.42, 0);
  }
  if (fill) {
    const roll = FILL[q - STEPS / 2];
    // It grows towards the new part. A world without a snare rolls on its toms alone.
    const most = 0.13 + 0.12 * ((q - STEPS / 2) / 7);
    if (roll === "s" && beat.snare.includes("x")) hit("snare", 0.3, 0.1, most, 1);
    else if (roll !== ".") hit("tom", 0.6 - 0.05 * (q - STEPS / 2), 0.25, most, 1);
    return out;
  }
  if (beat.snare[q] === "x" && !thin) hit("snare", 0.3, 0.1, 0.252, 1);
  if (beat.hat[q] === "x") {
    const before = [...beat.hat.slice(0, q)].filter((c) => c === "x").length;
    if (!thin || before % 2 === 0) hit("hat", 0.25, -0.3, 0.21, 2);
  } else if (bar >= FORM / 2 && q % 2 && chance(seed, s, 3) < 0.14) hit("hat", 0.1, -0.2, 0.08, 2);
  return out;
}

function harmony(world: World, q: number, bar: number): Event[] {
  const out: Event[] = [];
  const degree = world.bars[bar % 4];
  // Every other round the same chords sit higher.
  const low = Math.floor(bar / 4) % 2 ? 60 : 53;
  if (q === 0) out.push({ kind: "pad", notes: chord(world, degree, low), length: 15 });

  const root = bassOf(world, degree);
  if (q === 0 || q === 10) out.push({ kind: "bass", note: root, level: 0.42, length: q ? 4 : 7 });
  if (q === 14 && bar % FORM >= THIN && bar % 2) {
    const note = passing(world, root, bassOf(world, world.bars[(bar + 1) % 4]));
    if (note !== undefined) out.push({ kind: "bass", note, level: 0.3, length: 2 });
  }
  return out;
}

const bassOf = (world: World, degree: number) => bassRoot(world) + ((step(0, world.mode, degree) + 12) % 12);

/** The note just before the next one, on the way there; none when they are neighbours already. */
function passing(world: World, from: number, to: number): number | undefined {
  if (from === to) return undefined;
  const way = Math.sign(to - from);
  for (let n = to - way; n !== from; n -= way)
    if (world.mode.includes((n - bassRoot(world)) % 12)) return n;
  return undefined;
}

/** Now and then two to four notes of the chord, rising or falling. */
function twinkle(world: World, q: number, bar: number, seed: number): Event[] {
  const ask = (question: number) => chance(seed, bar, question);
  if (ask(10) > (bar % FORM < THIN ? 0.22 : 0.34)) return [];
  const count = 2 + Math.floor(ask(11) * 3);
  const gap = 2 + Math.floor(ask(12) * 2);
  const i = (q - 2 * Math.floor(ask(13) * 4)) / gap;
  if (i < 0 || i >= count || !Number.isInteger(i)) return [];

  const tones = chord(world, world.bars[bar % 4], 0).map((n) => n % 12);
  const places = Array.from({ length: COLUMNS }, (_, col) => ({ col, note: notesFor(world, "synth", COLUMNS, col)[0] }))
    .filter((p) => tones.includes(p.note % 12));
  const first = Math.floor(ask(14) * Math.max(places.length - count + 1, 1));
  const at = Math.min(first + (ask(15) < 0.5 ? i : count - 1 - i), places.length - 1);
  const { col, note } = places[at];
  return [{ kind: "twinkle", note, x: (col + 0.5) / COLUMNS, y: 0.45 + ask(16 + i) * 0.45, level: 0.22, length: 2 }];
}
