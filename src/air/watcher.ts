import { covered, type Grey, type Patch, search, settle } from "./flow.ts";
import { across, broad, closed, Grip, type Looked, metre, palm, span } from "./hand.ts";
import { Reach } from "./reach.ts";

/** A square of the camera's picture, in its pixels. It may hang over an edge. */
export interface Tile {
  x: number;
  y: number;
  side: number;
  /** Another hand that is followed, to be painted over: middle and size. */
  hide?: [x: number, y: number, r: number];
}

/** A player's hand, as the screen sees it: from 0 to 1, with y upwards. */
export interface Seen {
  key: string;
  x: number;
  y: number;
  /** Closed: it touches. */
  on: boolean;
  /** x and y of its 21 joints, in metres around the palm: a hand keeps its shape whatever the screen's. */
  joints: Float32Array;
}

interface Hand {
  key: string;
  /** Its palm, in the camera's pixels, and how far it moved with the last picture. */
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Around the palm. */
  joints: Float32Array;
  /** The same as it is shown: in metres, mirrored, and upwards. */
  shape: Float32Array;
  /** On which side its index finger is shown: 1 for the right and -1 for the left. And how many looks in a row disagreed. */
  side: number;
  turned: number;
  metre: number;
  /** Which of the smaller pictures it is searched in, and what of it. */
  level: number;
  rough: Patch;
  fine: Patch;
  /** Where its fingers are when they are out, and how that looked at the last look. */
  fingers: Patch;
  known: Uint8Array;
  /** 0 while the fingers are as they were at the last look, about 1 when they are not. */
  change: number;
  /** They were on their way when the last look was taken. */
  stirred: boolean;
  grip: Grip;
  /** Its place in the square of the last look, from 0 to 1. */
  seat: [number, number];
  missed: number;
  twin: number;
  /** What a look corrected, let out over a few pictures so that nothing jumps. */
  slip: [number, number];
  /** Where it was in the last pictures. */
  trail: [n: number, x: number, y: number][];
  shown: [number, number];
}

/** What is kept of a hand that got lost. */
interface Gone extends Pick<Hand, "key" | "x" | "y" | "metre" | "side" | "grip"> {
  time: number;
  /** When it was last searched for where it was. */
  looked: number;
}

/** So long and so near, in milliseconds and metres, a hand that got lost is taken for the same one. */
const BACK_MS = 1200;
const BACK = 0.3;
/** Milliseconds from one search for it to the next. */
const AGAIN_MS = 150;
/** Counts all hands there ever were: none is taken for one from before the camera was off. */
let count = 0;

/** Metres from a palm to the end of the hand. */
const HAND = 0.13;
/** Pictures kept: a look is done several pictures after its own. */
const KEPT = 14;
const LEVELS = 4;
/** From here on the fingers have moved, and how long a look holds at least while they have not. */
const CHANGED = 0.32;
const CALM_MS = 230;
const pixels = (level: number) => 2 ** (level + 1);
const clamp = (v: number, low: number, high: number) => Math.min(Math.max(v, low), high);

/**
 * Follows a player's hands through the camera's pictures. The tracker that knows where a
 * hand and its fingers are needs far longer than a picture lasts. So it looks at one
 * picture in several, at a square around the hand, and in between the hands are followed
 * by how their pixels move. Every hand has a tracker of its own; one without a hand
 * searches where something moved.
 */
export class Watcher {
  readonly wide: number;
  readonly high: number;
  /** How long a look at a hand takes, in milliseconds. */
  pace = 0;
  /** One place for each tracker. */
  private hands: (Hand | undefined)[];
  /** Hands that got lost a moment ago. */
  private gone: Gone[] = [];
  private asked: { tile: Tile; n: number; time: number; since: number }[] = [];
  private pictures: { n: number; levels: Grey[] }[] = [];
  private n = 0;
  private time = 0;
  private reach: Reach;
  /** When there last was a hand, and when one was last searched for. */
  private last = -1e9;
  private searched = -1e9;
  private turn = 0;
  /** What moved, in the smallest picture, and when each place was last searched, closely and widely. */
  private moved = new Float32Array(0);
  private seen: Float64Array[] = [];

  constructor(wide: number, high: number, trackers: number) {
    this.wide = wide;
    this.high = high;
    this.hands = Array.from({ length: trackers }, () => undefined);
    this.reach = new Reach(wide, high);
  }

  /** The next picture, in sizes of a half, a quarter, an eighth and a sixteenth. */
  see(levels: Grey[], now: number) {
    const before = this.pictures.at(-1);
    this.pictures.push({ n: ++this.n, levels });
    if (this.pictures.length > KEPT) this.pictures.shift();
    const dt = Math.min(now - this.time, 200);
    this.time = now;
    if (!before) return;
    for (const h of this.hands) {
      if (!h) continue;
      follow(h, before.levels, levels);
      h.trail.push([this.n, h.x, h.y]);
      if (h.trail.length > KEPT) h.trail.shift();
      h.slip = [h.slip[0] * 0.55, h.slip[1] * 0.55];
      this.last = now;
    }
    this.reach.hold(this.known, dt / 1000);
    this.notice(before.levels[LEVELS - 1], levels[LEVELS - 1]);
  }

  private get known(): Hand[] {
    return this.hands.filter((h) => !!h);
  }

  /** What tracker `i` should look at in the newest picture, if anything. */
  ask(i: number, now: number): Tile | undefined {
    if (!this.n || this.asked[i]?.n === this.n) return;
    const h = this.hands[i];
    // A tracker that rests can look at once when the fingers move. One that looks all the
    // time is mostly busy with an older picture then, and slows down everything else.
    const calm = h && !h.missed && h.change < CHANGED;
    if (calm && !h.stirred && this.time - this.asked[i].time < Math.max(CALM_MS, this.pace * 3)) return;
    if (h) h.stirred = !calm;
    const tile = h ? this.around(h, this.asked[i].tile.side) : this.search(i, now);
    if (tile) this.asked[i] = { tile, n: this.n, time: this.time, since: now };
    return tile;
  }

  /** What tracker `i` found there. */
  found(i: number, looked: Looked | undefined, now: number) {
    const { tile, n, time, since } = this.asked[i];
    const was = this.hands[i];
    if (!looked) {
      if (was && ++was.missed > 2) this.drop(i, now);
      return;
    }
    this.pace += (now - since - this.pace) * (this.pace ? 0.12 : 1);
    const at = Float32Array.from(looked.at, (v, k) => v * tile.side + (k % 2 ? tile.y : tile.x));
    const [x, y] = palm(at);
    const m = metre(at);
    // Two trackers with one hand between them: the one that came later lets go.
    const off = (o?: Hand) => {
      const spot = o?.trail.find((t) => t[0] === n);
      return spot ? Math.hypot(spot[1] - x, spot[2] - y) : Infinity;
    };
    const other = Math.min(...this.hands.map((o, k) => (k === i ? Infinity : off(o))));
    const twin = other < 0.07 * m;
    if (twin && (!was || ++was.twin > 2)) {
      this.hands[i] = undefined;
      return;
    }
    if (twin && was && other < off(was)) {
      // It saw the other hand, which may be closed while this one is open: look again.
      was.stirred = true;
      return;
    }
    const again = was ? undefined : this.back(x, y, m, now);
    const h: Hand = was ?? {
      key: again?.key ?? `air${++count}`, x, y, vx: 0, vy: 0, joints: at, shape: at, side: again?.side ?? 0, turned: 0, metre: m, level: 0,
      rough: { x: new Int16Array(0), y: new Int16Array(0) }, fine: { x: new Int16Array(0), y: new Int16Array(0) },
      fingers: { x: new Int16Array(0), y: new Int16Array(0) }, known: new Uint8Array(0), change: 0, stirred: true, grip: again?.grip ?? new Grip(), seat: [0.5, 0.5], missed: 0, twin: 0, slip: [0, 0], trail: [], shown: [NaN, NaN],
    };
    h.missed = 0;
    h.seat = [(x - tile.x) / tile.side, (y - tile.y) / tile.side];
    if (!twin) h.twin = 0;
    const [ox, oy] = [h.x + h.slip[0], h.y + h.slip[1]];
    h.joints = at.map((v, k) => v - (k % 2 ? y : x));
    h.metre = was ? h.metre * 0.6 + m * 0.4 : m;
    const flat = h.joints.map((v) => -v / h.metre);
    const is = across(flat);
    h.side ||= is < 0 ? -1 : 1;
    // A fist is easily taken for its other side. Only a hand that stays so has turned round.
    h.turned = h.side * is < -0.03 ? h.turned + 1 : 0;
    const over = h.turned > 3;
    if (over) [h.side, h.turned] = [-h.side, 0];
    const shape = broad(flat, h.side);
    // Fingers may be anywhere, but a palm hardly changes from look to look. Where it seems to,
    // the look was a poor one, as happens with fists, and counts for less.
    const [wide, long] = span(shape);
    const [w, l] = span(h.shape);
    const trust = was && !over ? clamp(0.01 / Math.max(Math.abs(wide - w), Math.abs(long - l), 1e-6), 0.25, 1) : 1;
    h.shape = shape.map((v, k) => h.shape[k] + (v - h.shape[k]) * trust);
    this.outline(h);
    // From the picture it was seen in to the newest one.
    [h.x, h.y] = [x, y];
    h.trail = [[n, x, y]];
    const later = this.pictures.filter((p) => p.n >= n);
    if (later.length) h.known = copy(h, later[0].levels);
    for (let k = 1; k < later.length; k++) {
      follow(h, later[k - 1].levels, later[k].levels);
      h.trail.push([later[k].n, h.x, h.y]);
    }
    if (was) h.slip = [ox - h.x, oy - h.y];
    else {
      if (!this.known.length && now - this.last > 1500) this.reach.begin(h, looked.side);
      this.hands[i] = h;
      this.reach.hold(this.known, 0);
    }
    this.last = now;
    const shut = closed(looked.real);
    const { on } = h.grip;
    if (shut > 0.25 && shut < 0.8) h.stirred = true;
    // Once they are clearly where they were going, there is nothing more to see.
    if (h.grip.feel(shut, time, now) !== on && (shut < 0.25 || shut > 0.8)) h.stirred = false;
  }

  /** Lets go of tracker `i`'s hand, but knows it again if it is back in a moment. */
  drop(i: number, now: number) {
    const h = this.hands[i];
    this.hands[i] = undefined;
    if (!h) return;
    const { key, x, y, metre, side, grip } = h;
    this.gone = this.gone.filter((g) => now - g.time < BACK_MS);
    this.gone.push({ key, x, y, metre, side, grip, time: now, looked: now });
  }

  /** The hand that got lost here a moment ago: a fist that was playing plays on, and need not open first. */
  private back(x: number, y: number, metre: number, now: number): Gone | undefined {
    const far = (g: Gone) => Math.hypot(g.x - x, g.y - y) / g.metre;
    const [g] = this.gone
      .filter((g) => now - g.time < BACK_MS && far(g) < BACK && Math.abs(Math.log(metre / g.metre)) < 0.35)
      .sort((a, b) => far(a) - far(b));
    if (g) this.gone.splice(this.gone.indexOf(g), 1);
    return g;
  }

  /** The hands as they are now. */
  show(): Seen[] {
    return this.known.map((h) => {
      const [px, py] = [h.x + h.slip[0], h.y + h.slip[1]];
      const [x, y] = this.reach.place(px, py);
      // A hand that rests trembles a little: the note under it should not.
      const keep = (was: number, is: number, by: number) => (was === was ? clamp(was, is - by, is + by) : is);
      h.shown = [keep(h.shown[0], x, 0.004), keep(h.shown[1], y, 0.006)];
      return { key: h.key, x: clamp(h.shown[0], 0, 1), y: clamp(h.shown[1], 0, 1), on: h.grip.on, joints: h.shape };
    });
  }

  /** The part of a hand that can be followed: its palm, and nothing of what is behind it. */
  private outline(h: Hand) {
    h.level = clamp(Math.round(Math.log2((0.04 * h.metre) / 14)), 0, LEVELS - 2);
    const patch = (level: number) => {
      const s = pixels(level);
      const p = (k: number) => [h.joints[k * 2] / s, h.joints[k * 2 + 1] / s];
      return covered([5, 9, 13, 17].map((k) => [...p(0).map((v, a) => v * 0.8 + p(k)[a] * 0.2), ...p(k), Math.max((0.01 * h.metre) / s, 1)]));
    };
    h.rough = patch(h.level);
    h.fine = h.level ? patch(h.level - 1) : h.rough;
    // Out from every knuckle, away from the wrist: there they are, or will be when the hand opens.
    const s = pixels(h.level);
    h.fingers = covered(
      [5, 9, 13, 17].map((k) => {
        const [wx, wy, kx, ky] = [h.joints[0] / s, h.joints[1] / s, h.joints[k * 2] / s, h.joints[k * 2 + 1] / s];
        return [kx + (kx - wx) * 0.2, ky + (ky - wy) * 0.2, kx + (kx - wx) * 0.9, ky + (ky - wy) * 0.9, Math.max((0.011 * h.metre) / s, 1)];
      }),
    );
  }

  /**
   * A square around a hand that is followed. The tracker expects the hand where it was in
   * the square before, and as large: so it moves along with the hand, and its palm comes
   * to the middle in small steps.
   */
  private around(h: Hand, before: number): Tile {
    const want = clamp(0.72 * h.metre, 130, Math.min(this.wide, this.high));
    const side = clamp(want, before * 0.74, before * 1.35);
    const to = (is: number) => is + clamp(0.5 - is, -0.05, 0.05);
    const tile: Tile = { x: h.x - to(h.seat[0]) * side, y: h.y - to(h.seat[1]) * side, side };
    const other = this.known.find((o) => o !== h);
    if (other) {
      // Or the tracker may change over to it. As much of it as does not touch this one,
      // which may be larger than it was last taken for.
      const apart = Math.max(Math.abs(other.x - h.x), Math.abs(other.y - h.y));
      const m = Math.max(other.metre, h.metre);
      const r = Math.min(HAND * other.metre, apart - HAND * m);
      if (r > 0.04 * m) tile.hide = [other.x, other.y, r];
    }
    return tile;
  }

  /** Remembers where something moves, other than the hands that are followed. */
  private notice(a: Grey, b: Grey) {
    if (this.moved.length !== b.px.length) {
      this.moved = new Float32Array(b.px.length);
      this.seen = [0, 1].map(() => new Float64Array(b.px.length).fill(-1e9));
    }
    const cell = pixels(LEVELS - 1);
    for (let i = 0; i < b.px.length; i++) {
      const d = Math.abs(b.px[i] - a.px[i]);
      this.moved[i] = Math.max(this.moved[i] * 0.96, d > 7 ? Math.min(d, 40) : 0);
    }
    for (const h of this.known) {
      const r = (0.15 * h.metre) / cell;
      for (let y = Math.max(Math.floor(h.y / cell - r), 0); y < Math.min(h.y / cell + r, b.h); y++)
        for (let x = Math.max(Math.floor(h.x / cell - r), 0); x < Math.min(h.x / cell + r, b.w); x++)
          this.moved[y * b.w + x] = 0;
    }
  }

  /** Where a hand may be: where something moved, or else where nobody has looked for long. */
  private search(i: number, now: number): Tile | undefined {
    const { known, moved } = this;
    // With no hand in sight one tracker is enough.
    if (!moved.length || this.hands.findIndex((h) => !h) !== i) return;
    const cell = pixels(LEVELS - 1);
    const [w, h] = [Math.floor(this.wide / cell), Math.floor(this.high / cell)];
    const whole = Math.min(this.wide, this.high);
    const other = known[0];
    const hide: Tile["hide"] = other && [other.x, other.y, HAND * other.metre];
    // A hand that just got lost is most likely still there, and its note is waiting.
    const lost = this.gone.find((g) => now - g.time < BACK_MS && now - g.looked >= AGAIN_MS);
    if (lost) {
      lost.looked = now;
      const side = clamp(0.9 * lost.metre, 130, whole);
      return { x: lost.x - side / 2, y: lost.y - side / 2, side, hide };
    }
    // In turn a closer look, for the sofa, and the whole height, for hands nearby.
    const wide = this.turn % 2;
    const seen = this.seen[wide];
    const side = wide ? whole : whole * 0.55;
    const n = Math.floor(side / cell);
    const age = (c: number) => Math.min(now - seen[c], 4000);
    // A television or a fan moves all the time, and is no hand: it has to wait for its turn.
    const stirs = (c: number) => moved[c] * Math.min(age(c) / 1500, 1);
    let [left, top, most, stir] = [0, 0, -1, 0];
    const step = Math.max(Math.floor(n / 4), 1);
    const starts = (long: number) => [...Array.from({ length: Math.floor((long - n) / step) + 1 }, (_, k) => k * step), long - n];
    for (const y of starts(h))
      for (const x of starts(w)) {
        let [sum, old] = [0, 0];
        for (let v = y; v < y + n; v++)
          for (let u = x; u < x + n; u++) {
            sum += stirs(v * w + u);
            old += age(v * w + u);
          }
        const score = sum + old * 0.0007;
        if (score > most) [left, top, most, stir] = [x, y, score, sum];
      }
    const alone = !known.length && now - this.last > 20_000;
    const pause = known.length ? (stir > 60 ? 450 : 900) : stir > 60 ? (alone ? 220 : 0) : alone ? 700 : 330;
    if (now - this.searched < pause) return;
    this.searched = now;
    this.turn++;
    if (stir > 0) {
      // What moves goes to the middle: at the edge a hand would be cut in half.
      let [x, y] = [0, 0];
      for (let v = top; v < top + n; v++)
        for (let u = left; u < left + n; u++) {
          x += (stirs(v * w + u) / stir) * u;
          y += (stirs(v * w + u) / stir) * v;
        }
      left = clamp(Math.round(x + 0.5 - n / 2), 0, w - n);
      top = clamp(Math.round(y + 0.5 - n / 2), 0, h - n);
    }
    for (let v = top; v < top + n; v++) seen.fill(now, v * w + left, v * w + left + n);
    return { x: left * cell, y: top * cell, side, hide };
  }
}

/** What is seen where a hand's fingers are, or a pixel beside. */
function copy(h: Hand, levels: Grey[], dx = 0, dy = 0): Uint8Array {
  const { w, h: high, px } = levels[h.level];
  const s = pixels(h.level);
  const [x, y] = [Math.round(h.x / s) + dx, Math.round(h.y / s) + dy];
  return Uint8Array.from(h.fingers.x, (u, i) => px[clamp(y + h.fingers.y[i], 0, high - 1) * w + clamp(x + u, 0, w - 1)]);
}
/** How little two of these have in common, whatever the light. */
function unlike(a: Uint8Array, b: Uint8Array): number {
  const n = a.length;
  let [ma, mb, aa, bb, ab] = [0, 0, 0, 0, 0];
  for (let i = 0; i < n; i++) {
    ma += a[i] / n;
    mb += b[i] / n;
  }
  for (let i = 0; i < n; i++) {
    aa += (a[i] - ma) ** 2;
    bb += (b[i] - mb) ** 2;
    ab += (a[i] - ma) * (b[i] - mb);
  }
  return 1 - ab / (Math.sqrt(aa * bb) + n * 8);
}

/** Moves a hand on from one picture to the next. */
function follow(h: Hand, a: Grey[], b: Grey[]) {
  const s = pixels(h.level);
  const from = (guess: [number, number]) => search(a[h.level], b[h.level], h.rough, h.x / s, h.y / s, guess, 11);
  let m = from([h.vx / s, h.vy / s]);
  if (m.doubt > 0.3 && Math.hypot(h.vx, h.vy) > s) {
    // It may have stopped.
    const still = from([0, 0]);
    if (still.doubt < m.doubt) m = still;
  }
  const fine = Math.max(h.level - 1, 0);
  const f = pixels(fine);
  const exact = settle(a[fine], b[fine], h.fine, h.x / f, h.y / f, [(m.dx * s) / f, (m.dy * s) / f]);
  const doubt = Math.min(m.doubt, exact.doubt);
  if (doubt > 0.6) {
    // Blurred or covered: it goes on for a moment as it went, until the next look.
    h.vx *= 0.7;
    h.vy *= 0.7;
  } else [h.vx, h.vy] = exact.doubt < 0.9 ? [exact.dx * f, exact.dy * f] : [m.dx * s, m.dy * s];
  h.x += h.vx;
  h.y += h.vy;
  if (!h.known.length) return;
  h.change = 2;
  for (const dy of [0, -1, 1])
    for (const dx of [0, -1, 1]) if (h.change > CHANGED / 2) h.change = Math.min(h.change, unlike(h.known, copy(h, b, dx, dy)));
}
