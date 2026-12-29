import { type Inst, instrument, INSTRUMENTS, type Role } from "../instruments.ts";
import { columnAt } from "./scale.ts";

/** Four bars, the length of the backing's chords, so that a loop always fits them. */
export const LOOP_BEATS = 16;
/** Loops snap to sixteenths. */
const GRID = 0.25;
const MOST = 400;
/** Beats between two points of a gesture: closer ones add nothing to hear. */
const FINE = 0.03;
/** Far more than a finger can make in one round. */
const MOST_POINTS = 5000;
/** The song starts over with every visit: a loop from an earlier one was played long before it. */
const LONG_AGO = -1e9;

export interface Point {
  /** Beats since the finger came down. */
  at: number;
  x: number;
  y: number;
}

/** One finger, from touch to lift. */
export interface Gesture {
  inst: Inst;
  cols: number;
  /** Beat within the loop, 0 to LOOP_BEATS. */
  start: number;
  /** Beat of the song when it was played: it does not echo itself at once. */
  origin: number;
  points: Point[];
  length: number;
}

type Layer = Gesture[];

/** A gesture whose finger is still down. */
interface Open {
  gesture: Gesture;
  /** Where the finger went last, when that came too soon to be kept. */
  pending?: Point;
}

/** The beat a gesture is first heard again: not at once, or it would echo itself. */
function firstRepeat({ start, origin }: Gesture) {
  return start + (Math.floor((origin + 0.5 - start) / LOOP_BEATS) + 1) * LOOP_BEATS;
}

const round = (v: number) => Math.round(v * 1000) / 1000;
const within = (v: unknown, low: number, high: number): v is number => typeof v === "number" && v >= low && v <= high;

/** A gesture as it was saved, or nothing when it is damaged. */
function revive(data: unknown): Gesture | undefined {
  if (!data || typeof data !== "object") return undefined;
  const { inst, cols, start, length, points } = data as Record<string, unknown>;
  const known = INSTRUMENTS.find((i) => i.id === inst);
  if (!known || !within(cols, 1, known.most) || !Number.isInteger(cols)) return undefined;
  if (!within(start, 0, LOOP_BEATS) || start === LOOP_BEATS || !within(length, 0.001, LOOP_BEATS)) return undefined;
  if (!Array.isArray(points) || !points.length || points.length > MOST_POINTS) return undefined;
  const out: Point[] = [];
  for (const p of points) {
    if (!Array.isArray(p)) return undefined;
    const [at, x, y] = p as unknown[];
    if (!within(at, out.at(-1)?.at ?? 0, LOOP_BEATS) || !within(x, 0, 1) || !within(y, 0, 1)) return undefined;
    out.push({ at, x, y });
  }
  if (out[0].at) return undefined;
  return { inst: known.id, cols, start, origin: LONG_AGO, points: out, length };
}

export class Looper {
  layers: Layer[] = [];
  recording = false;
  private open = new Map<string, Open>();
  private past: Layer[][] = [];
  /** The loop of an earlier visit, until something new is played. */
  private kept?: Layer[];

  get count() {
    return this.layers.reduce((n, l) => n + l.length, 0);
  }
  get full() {
    return this.count >= MOST;
  }
  get canUndo() {
    return this.past.length > 0;
  }
  /** Whether the loop itself plays this part by a beat: what was just played is not heard again yet. */
  has(role: Role, beat: number) {
    return this.layers.some((l) => l.some((g) => instrument(g.inst).role === role && firstRepeat(g) <= beat));
  }

  record() {
    if (this.recording || this.full) return;
    this.past.push(this.layers);
    this.layers = [...this.layers, []];
    this.recording = true;
  }

  stop(beat: number) {
    if (!this.recording) return;
    for (const key of [...this.open.keys()]) this.end(key, beat);
    this.close();
  }
  private close() {
    this.open.clear();
    this.recording = false;
    // Nothing played: as if it had not been pressed.
    if (!this.layers.at(-1)?.length) this.layers = this.past.pop() ?? [];
  }

  /** Takes back the last recording, or the last clear. */
  undo() {
    this.open.clear();
    this.recording = false;
    this.layers = this.past.pop() ?? this.layers;
    if (this.layers === this.kept) this.kept = undefined;
  }

  clear() {
    if (this.recording) this.close();
    if (!this.layers.length) return;
    this.past.push(this.layers);
    this.layers = [];
  }

  /** `snap` moves it onto the grid. Without a beat to hear, free playing should stay as it was played. */
  begin(key: string, inst: Inst, cols: number, x: number, y: number, beat: number, snap = true): Gesture | undefined {
    if (!this.recording || this.count + this.open.size >= MOST) return undefined;
    // From here on Undo is for what is played now: one press too many must not start an old loop.
    if (this.kept) this.past = this.past.filter((p) => p !== this.kept);
    this.kept = undefined;
    const from = snap ? Math.round(beat / GRID) * GRID : beat;
    const start = ((from % LOOP_BEATS) + LOOP_BEATS) % LOOP_BEATS;
    // Beats of the later points count from the touch itself: the whole gesture moves onto the grid.
    const gesture: Gesture = { inst, cols, start, origin: beat, points: [{ at: 0, x, y }], length: 0 };
    this.open.set(key, { gesture });
    return gesture;
  }

  move(key: string, x: number, y: number, beat: number) {
    const o = this.open.get(key);
    if (!o) return;
    const { points, cols, origin } = o.gesture;
    const last = points[points.length - 1];
    const at = Math.max(beat - origin, last.at);
    if (at >= LOOP_BEATS) return;
    // Another note is always kept, however soon it came.
    if (at - last.at >= FINE || columnAt(x, cols) !== columnAt(last.x, cols)) {
      points.push({ at, x, y });
      o.pending = undefined;
    } else o.pending = { at, x, y };
  }

  end(key: string, beat: number) {
    const o = this.open.get(key);
    if (!o) return;
    this.open.delete(key);
    const g = o.gesture;
    if (o.pending) g.points.push(o.pending);
    g.length = Math.min(Math.max(beat - g.origin, 0.1), LOOP_BEATS);
    this.layers.at(-1)?.push(g);
  }

  /** The gestures that begin from one beat up to, not including, another. */
  due(from: number, to: number): { gesture: Gesture; beat: number }[] {
    const out: { gesture: Gesture; beat: number }[] = [];
    for (const layer of this.layers)
      for (const gesture of layer) {
        const beat = gesture.start + Math.ceil((from - gesture.start) / LOOP_BEATS) * LOOP_BEATS;
        if (beat < to && beat >= firstRepeat(gesture)) out.push({ gesture, beat });
      }
    return out;
  }

  /**
   * A finger held for the whole loop lifts after its own repeat should have begun.
   * Gives the beat of that repeat when it would still be sounding at `beat`.
   */
  late(gesture: Gesture, beat: number): number | undefined {
    if (!this.layers.some((l) => l.includes(gesture))) return undefined;
    const { start, length } = gesture;
    const began = start + (Math.ceil((beat - start) / LOOP_BEATS) - 1) * LOOP_BEATS;
    return began >= firstRepeat(gesture) && began + length > beat ? began : undefined;
  }

  /** The finished recordings as plain data, small enough to keep in the browser. */
  save(): unknown {
    const done = this.recording ? this.layers.slice(0, -1) : this.layers;
    const place = (v: number) => round(Math.min(Math.max(v, 0), 1));
    return {
      layers: done.map((l) =>
        l.map(({ inst, cols, start, length, points }) => ({
          inst,
          cols,
          start: round(start) % LOOP_BEATS,
          length: round(length),
          points: points.map((p) => [round(p.at), place(p.x), place(p.y)]),
        })),
      ),
    };
  }

  /** Puts a saved loop where Undo finds it. Damaged data is refused and changes nothing. */
  load(data: unknown): boolean {
    const saved = data && typeof data === "object" ? (data as { layers?: unknown }).layers : undefined;
    if (this.recording || !Array.isArray(saved) || !saved.length) return false;
    const layers: Layer[] = [];
    for (const l of saved) {
      if (!Array.isArray(l) || !l.length || l.length > MOST) return false;
      const layer = l.map(revive);
      if (!layer.every((g) => g !== undefined)) return false;
      layers.push(layer);
    }
    if (layers.reduce((n, l) => n + l.length, 0) > MOST) return false;
    this.kept = layers;
    this.past.push(layers);
    return true;
  }
}
