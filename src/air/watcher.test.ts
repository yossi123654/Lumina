import assert from "node:assert/strict";
import { test } from "node:test";
import { smaller } from "./flow.ts";
import { across, broad, closed, Grip, type Looked, metre, palm, span } from "./hand.ts";
import { Reach } from "./reach.ts";
import { scene } from "./scene.ts";
import { type Seen, type Tile, Watcher } from "./watcher.ts";

/** A right hand's joints in metres, palm towards the camera: `shut` from 0, open, to 1, a fist. */
function joints(shut: number): number[][] {
  const all = [[0, 0, 0], [0.025, -0.02, 0], [0.05, -0.045, 0], [0.065, -0.065, 0], [0.078, -0.082, 0]];
  if (shut > 0.5) all.splice(3, 2, [0.03, -0.07, 0.02], [0.012, -0.08, 0.03]);
  [[0.026, 0.088], [0.003, 0.093], [-0.019, 0.088], [-0.038, 0.077]].forEach(([x, y], f) => {
    let [v, z, bend] = [-y, 0, 0];
    all.push([x, v, 0]);
    for (const [k, long] of [0.044, 0.028, 0.021].entries()) {
      bend += [1.45, 1.7, 1.1][k] * shut;
      v -= Math.cos(bend) * long;
      z += Math.sin(bend) * long;
      all.push([x + (1.2 - f) * 0.01 * (k + 1) * (1 - shut), v, z]);
    }
  });
  return all;
}
/** From the wrist to the middle of the palm. */
const [PX, PY] = palm(joints(0).flatMap(([x, y]) => [x, y]));

interface Player {
  /** Of the palm in the camera's picture of 1280 by 720, and how closed it is. Nothing while it is out of sight. */
  (ms: number): { x: number; y: number; shut: number } | undefined;
}
/** Plays a scene of so many seconds, with trackers that take `slow` milliseconds a look. One look in `poor` sees a hand far too thin, or even its other side; while they are `blind` they see nothing. */
function play(
  players: Player[],
  seconds: number,
  { size = 366, slow = 75, trackers = 2, poor = 0, thin = (_ms: number): number => 0.25, blind = (_ms: number): boolean => false } = {},
) {
  const w = new Watcher(1280, 720, trackers);
  const busy: { until: number; tile: Tile; taken: number }[] = [];
  /** Where each tracker expects its hand, as the real one does. */
  const seats: ([number, number] | undefined)[] = [];
  const shown: { ms: number; hands: Seen[] }[] = [];
  let looks = 0;
  const look = (tile: Tile, taken: number, i: number): Looked | undefined => {
    looks++;
    if (blind(taken)) return;
    const inside = players
      .map((p) => p(taken))
      .filter((h) => h && h.x > tile.x && h.x < tile.x + tile.side && h.y > tile.y && h.y < tile.y + tile.side && h.x > 0 && h.x < 1280)
      .filter((h) => !tile.hide || Math.hypot(h!.x - tile.hide[0], h!.y - tile.hide[1]) > tile.hide[2])
      .map((h) => ({ ...h!, u: (h!.x - tile.x) / tile.side, v: (h!.y - tile.y) / tile.side }));
    const seat = seats[i];
    const hand = inside.find((h) => !seat || Math.hypot(h.u - seat[0], h.v - seat[1]) < 0.14);
    seats[i] = hand && [hand.u, hand.v];
    if (!hand) return;
    const j = joints(hand.shut);
    const narrow = poor && looks % poor === 0 ? thin(taken) : 1;
    const wobble = (k: number) => 0.003 * Math.sin(taken * 0.7 + k * 2.1);
    return {
      at: j.flatMap(([x, y], k) => [hand.u + (((x - PX) * narrow + wobble(k)) * size) / tile.side, hand.v + ((y - PY + wobble(k + 40)) * size) / tile.side]),
      real: j.flat(),
      side: 1,
    };
  };
  for (let n = 0; n < seconds * 30; n++) {
    const now = (n * 1000) / 30;
    const palms = players.flatMap((p) => {
      const h = p(now);
      return h ? [{ x: h.x / 2, y: h.y / 2, r: (0.043 * size) / 2, shut: h.shut }] : [];
    });
    // Looks that end between two pictures are heard as they end.
    const ended = busy.map((b, i) => ({ b, i })).filter(({ b }) => b && b.until <= now).sort((a, b) => a.b.until - b.b.until);
    for (const { b, i } of ended) {
      delete busy[i];
      w.found(i, look(b.tile, b.taken, i), b.until);
      shown.push({ ms: b.until, hands: w.show() });
    }
    w.see(smaller(scene(palms, 640, 360), 4), now);
    shown.push({ ms: now, hands: w.show() });
    for (let i = 0; i < trackers; i++) {
      if (busy[i]) continue;
      const tile = w.ask(i, now);
      if (tile) busy[i] = { until: now + slow, tile, taken: now };
    }
  }
  return { shown, looks };
}
/** The least error of a straight line through what is on the screen against where the hand was: the reach may lie anywhere. */
function error(pairs: [number, number][]) {
  const mean = (i: 0 | 1) => pairs.reduce((s, p) => s + p[i], 0) / pairs.length;
  const [mx, my] = [mean(0), mean(1)];
  const k = pairs.reduce((s, [x, y]) => s + (x - mx) * (y - my), 0) / pairs.reduce((s, [x]) => s + (x - mx) ** 2, 0);
  const off = pairs.map(([x, y]) => Math.abs((y - my) / k - (x - mx))).sort((a, b) => a - b);
  return { k, middle: off[Math.floor(off.length / 2)], most: off[Math.floor(off.length * 0.95)] };
}

test("open, half and closed hands are told apart, whatever the thumb does", () => {
  const shut = [0, 0.3, 0.55, 1].map((s) => closed(joints(s).flat()));
  assert.ok(shut[0] < 0.05 && shut[1] < 0.2 && shut[2] > 0.25 && shut[2] < 0.66 && shut[3] > 0.95, shut.join(" "));
  const atEase = joints(0);
  atEase[4] = atEase[8].map((v, i) => v + (i ? 0.01 : 0.012));
  assert.ok(closed(atEase.flat()) < 0.05);
});

test("the size of a hand holds when it turns aside", () => {
  const flat = (turn: number) => joints(0).flatMap(([x, y]) => [x * turn * 366, y * 366]);
  assert.ok(Math.abs(metre(flat(1)) - 366) < 30);
  assert.ok(Math.abs(metre(flat(0.3)) - 366) < 30);
});

test("a hand must open before it can play, and trembling does not repeat the note", () => {
  const g = new Grip();
  let t = 1000;
  const feel = (shut: number) => g.feel(shut, (t += 70), t + 80);
  assert.deepEqual([1, 1, 0.9].map(feel), [false, false, false]);
  assert.deepEqual([0.1, 0.1, 0.5, 0.9, 1].map(feel).at(-1), true);
  assert.ok([0.75, 0.62, 0.7, 0.6, 0.72].map(feel).every(Boolean));
  assert.equal([0.2, 0.05].map(feel).at(-1), false);
  assert.ok(![0, 0.33, 0, 0.3, 0.1].map(feel).some(Boolean), "an odd look plays nothing");
});

test("the reach is the same for near and far players, and hands pull it along", () => {
  for (const m of [366, 700]) {
    const r = new Reach(1280, 720);
    r.begin({ x: 640, y: 360, metre: m }, 0);
    const [a] = r.place(640, 360);
    const [b] = r.place(640 - 0.2 * m, 360);
    assert.ok(Math.abs(a - 0.5) < 0.02, `begins at ${a}`);
    // The player's right is to the right on the screen, though to the left in the picture.
    assert.ok(Math.abs(b - a - 0.2 / 0.95) < 0.03, `${m}: ${b - a}`);
  }
  const r = new Reach(1280, 720);
  r.begin({ x: 640, y: 360, metre: 366 }, 1);
  assert.ok(r.place(640, 360)[0] > 0.6, "a right hand begins on the right");
  r.hold([{ x: 200, y: 360, metre: 366 }], 0.03);
  const at = r.place(200, 360)[0];
  assert.ok(at <= 1.0001 && at > 0.98);
  assert.ok(r.place(230, 360)[0] < at - 0.05, "and coming back moves at once");
  // Two hands further apart than the reach both stay on the screen.
  r.hold([{ x: 200, y: 360, metre: 366 }, { x: 700, y: 300, metre: 366 }], 0.03);
  for (const x of [200, 700]) assert.ok(r.place(x, 330)[0] > -0.001 && r.place(x, 330)[0] < 1.001);
});

test("a hand is found, and shown where it is although a look takes much longer than a picture", () => {
  const at = (ms: number) => ({ x: 640 + 120 * Math.sin(ms / 330), y: 330 + 50 * Math.sin(ms / 240), shut: 0 });
  const { shown } = play([at], 5);
  const first = shown.find((s) => s.hands.length)!.ms;
  assert.ok(first < 700, `found after ${first} ms`);
  const later = shown.filter((s) => s.ms > 1500 && s.hands.length);
  assert.ok(later.length > 0.98 * shown.filter((s) => s.ms > 1500).length, "it was lost at times");
  assert.equal(new Set(later.map((s) => s.hands[0].key)).size, 1);
  const { middle, most } = error(later.map((s) => [at(s.ms).x, s.hands[0].x]));
  // At the sofa 366 pixels are a metre: 5 mm in the middle, and rarely 15.
  assert.ok(middle < 2 && most < 5.5, `off by ${middle.toFixed(1)} and ${most.toFixed(1)} pixels`);
});

test("a hand is shown in its own shape, mirrored and upright, from near and from far", () => {
  const real = joints(0);
  for (const size of [300, 366, 600]) {
    const { shown } = play([() => ({ x: 640, y: 360, shut: 0 })], 2.5, { size });
    const hand = shown.at(-1)!.hands[0];
    assert.ok(hand, `none at ${size}`);
    const off = real.flatMap(([x, y], k) => [hand.joints[k * 2] + (x - PX), hand.joints[k * 2 + 1] + (y - PY)]);
    // Each look is off by up to 3 mm in this test, and so is what its size is taken from.
    assert.ok(Math.max(...off.map(Math.abs)) < 0.011, `${size}: ${off.map((v) => Math.round(v * 1000))} mm`);
  }
});

test("a hand seen from its edge is still shown as a hand, with the thumb where it was", () => {
  for (const turn of [0, 0.7, 2.4]) {
    const seen = (thin: number) =>
      Float32Array.from(joints(1).flatMap(([x, y]) => [x * thin * Math.cos(turn) + y * Math.sin(turn), x * thin * Math.sin(turn) - y * Math.cos(turn)]));
    const front = across(seen(1));
    assert.deepEqual(broad(seen(1), front), seen(1), "one seen from the front stays as it is");
    for (const thin of [0.3, 0.02, -0.2]) {
      const wide = across(broad(seen(thin), front));
      assert.ok(Math.sign(wide) === Math.sign(front) && Math.abs(Math.abs(wide) - 0.05) < 0.002, `${turn} ${thin}: ${wide}`);
    }
  }
});

test("a poor look now and then does not squash the hand", () => {
  // It moves its fingers, so that it is looked at often.
  const at = (ms: number) => ({ x: 640, y: 360, shut: 0.2 + 0.2 * Math.sin(ms / 90) });
  for (const thin of [0.25, -1]) {
    const { shown } = play([at], 5, { poor: 7, thin: () => thin });
    const wide = shown.filter((s) => s.ms > 1500 && s.hands.length).map((s) => span(s.hands[0].joints)[0]);
    assert.ok(wide.length > 50 && Math.min(...wide) > 0.045, `${thin}: down to ${(Math.min(...wide) * 1000).toFixed(0)} mm`);
  }
  const { shown } = play([at], 3, { poor: 1, thin: (ms) => (ms < 1500 ? 1 : -1) });
  const side = (ms: number) => Math.sign(across(shown.findLast((s) => s.ms < ms)!.hands[0].joints));
  assert.ok(side(1500) === -1 && side(1600) === -1 && side(2200) === 1, "one that has turned round is shown so, but not at once");
});

test("closing the hand touches and opening it lets go, within a look or two", () => {
  const shut = (ms: number) => {
    const t = ms % 1200;
    return ms < 1500 ? 0 : Math.min(Math.max(Math.min(t - 200, 800 - t) / 140, 0), 1);
  };
  const { shown } = play([(ms) => ({ x: 600 + ms / 40, y: 300, shut: shut(ms) })], 6);
  const late: number[] = [];
  let on = false;
  for (const { ms, hands } of shown) {
    if (!hands.length || hands[0].on === on) continue;
    on = hands[0].on;
    // The hand is half closed 270 ms into each round, and half open again at 730.
    late.push((ms % 1200) - (on ? 270 : 730));
  }
  assert.equal(late.length, 8, `${late.map(Math.round)}`);
  assert.ok(Math.max(...late) < 190 && Math.min(...late) > -20, `${late.map(Math.round)}`);
});

test("two hands stay two, each with its own name, and one that leaves is gone", () => {
  const left: Player = (ms) => ({ x: 760 + 40 * Math.sin(ms / 400), y: 320, shut: 0 });
  const right: Player = (ms) => (ms < 800 || ms > 3500 ? undefined : { x: 500 + 40 * Math.cos(ms / 300), y: 300, shut: 0 });
  const { shown } = play([left, right], 5);
  const both = shown.filter((s) => s.ms > 2000 && s.ms < 3500);
  assert.ok(both.filter((s) => s.hands.length === 2).length > 0.95 * both.length);
  assert.equal(new Set(both.flatMap((s) => s.hands.map((h) => h.key))).size, 2);
  const [a, b] = both.at(-1)!.hands.map((h) => h.x);
  assert.ok(Math.abs(a - b) > 0.5, "they are apart on the screen as in the room");
  assert.ok(shown.filter((s) => s.ms > 4300).every((s) => s.hands.length === 1));
});

test("with nobody there it looks rarely, and does not spend the computer on it", () => {
  const { looks, shown } = play([], 6);
  assert.ok(shown.every((s) => !s.hands.length));
  assert.ok(looks < 6 * 4, `${looks} looks`);
});

/** Two hands, 366 pixels a metre, that are looked at every third picture: `sees` says which of them each look shows. */
function pair() {
  const w = new Watcher(1280, 720, 2);
  const hands = [{ x: 520, y: 360, shut: 0 }, { x: 760, y: 360, shut: 0 }];
  let n = 0;
  return (sees: (hand: number) => number = (hand) => hand, change = () => {}) => {
    change();
    const now = ++n * 33;
    w.see(smaller(scene(hands.map(({ x, y, shut }) => ({ x: x / 2, y: y / 2, r: 8, shut })), 640, 360), 4), now);
    for (const i of n % 3 ? [] : [0, 1]) {
      const tile = w.ask(i, now);
      if (!tile) continue;
      // Until it has a hand, each tracker finds its own.
      const { x, y, shut } = hands[sees(i)];
      const j = joints(shut);
      const at = j.flatMap(([u, v]) => [(x + (u - PX) * 366 - tile.x) / tile.side, (y + (v - PY) * 366 - tile.y) / tile.side]);
      w.found(i, { at, real: j.flat(), side: 1 }, now + 20);
    }
    return { seen: w.show(), hands };
  };
}

test("a look that shows the other hand, a closed one, does not close this one", () => {
  const next = pair();
  let { seen, hands } = next();
  for (let k = 0; k < 90 && seen.length < 2; k++) ({ seen } = next());
  assert.equal(seen.length, 2);
  const [a, b] = seen.map((s) => s.key);
  const on = (key: string) => seen.find((s) => s.key === key)?.on;
  for (let k = 0; k < 20; k++) ({ seen } = next(undefined, () => (hands[1].shut = 1)));
  assert.deepEqual([on(a), on(b)], [false, true]);
  const before = seen.find((s) => s.key === a)!.x;
  let wrong = 0;
  for (let k = 0; k < 30 && on(a) !== undefined; k++) {
    ({ seen } = next((i) => (i ? 1 : (wrong++, 1))));
    assert.ok(!on(a), "it plays a note that nobody played");
    if (on(a) === false) assert.ok(Math.abs(seen.find((s) => s.key === a)!.x - before) < 0.02, "it jumps");
  }
  assert.equal(wrong, 3, "a tracker that stays with the other hand is freed");
  assert.equal(on(b), true);
});

test("two hands that really meet still open and close", () => {
  const next = pair();
  let { seen, hands } = next();
  for (let k = 0; k < 90 && seen.length < 2; k++) ({ seen } = next());
  const [a, b] = seen.map((s) => s.key);
  // They come together, but for 20 pixels.
  const close = () => {
    hands[0].x += 11;
    hands[1].x -= 11;
  };
  for (let k = 0; k < 10; k++) ({ seen } = next(undefined, close));
  assert.equal(seen.length, 2);
  for (let k = 0; k < 5 && !seen.some((s) => s.on); k++) ({ seen } = next(undefined, () => (hands[0].shut = Math.min(hands[0].shut + 0.34, 1))));
  assert.deepEqual(seen.map((s) => [s.key, s.on]), [[a, true], [b, false]]);
});

test("a fist that is lost for a moment plays on, and one that never opened stays silent", () => {
  for (const opened of [true, false]) {
    const at = (ms: number) => ({ x: 640 + 40 * Math.sin(ms / 400), y: 340, shut: opened && ms < 1200 ? 0 : 1 });
    const { shown } = play([at], 5, { blind: (ms) => ms > 2200 && ms < 2700 });
    const gone = shown.filter((s) => s.ms > 2200 && !s.hands.length);
    assert.ok(gone.length, "it was never lost");
    const back = shown.filter((s) => s.ms > gone.at(-1)!.ms);
    assert.ok(back.length > 30, `gone until ${gone.at(-1)!.ms}`);
    assert.equal(new Set(shown.flatMap((s) => s.hands.map((h) => h.key))).size, 1, "it has another name now");
    assert.ok(back.every((s) => s.hands[0].on === opened), `${opened}`);
  }
});

test("a fist that comes back too late, or elsewhere, has to open first", () => {
  for (const [until, x] of [[4200, 640], [2700, 900]]) {
    const at = (ms: number) => ({ x: ms < 2300 ? 640 : x, y: 340, shut: ms < 1200 ? 0 : 1 });
    const { shown } = play([at], 6, { blind: (ms) => ms > 2200 && ms < until });
    const gone = shown.findLast((s) => s.ms > 2200 && !s.hands.length)!.ms;
    const back = shown.filter((s) => s.ms > gone);
    assert.ok(back.length > 30 && back.every((s) => !s.hands[0].on), `${until} ${x}`);
  }
});
