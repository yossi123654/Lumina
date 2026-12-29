import assert from "node:assert/strict";
import { test } from "node:test";
import { covered, type Grey, half, search, settle, smaller } from "./flow.ts";
import { type Look, scene } from "./scene.ts";

/** A hand of this size at a place in the picture. */
const picture = (x: number, y: number, how: Look = {}) => scene([{ x, y, r: 26 }], 320, 180, how);
/** Kept inside the hand: what is behind it does not move along. */
const inside = (by: number) => covered([[0, 0, 0, 0, 26 / by - 2]]);

/** As the watcher does it: a search in the small picture, then to the point in a larger one. */
function followed(a: Grey, b: Grey, x: number, y: number, guess: [number, number] = [0, 0]) {
  const [small, large] = [smaller(a, 3), smaller(b, 3)];
  const rough = search(small[2], large[2], inside(4), x / 4, y / 4, [guess[0] / 4, guess[1] / 4], 7);
  const { dx, dy, doubt } = settle(small[1], large[1], inside(2), x / 2, y / 2, [rough.dx * 2, rough.dy * 2]);
  return { dx: dx * 2, dy: dy * 2, doubt };
}

test("a smaller picture keeps the light, whatever the length of its rows", () => {
  const rows = new Uint8Array([10, 20, 0, 0, 30, 40, 9, 9, 50, 60, 0, 0, 70, 80, 9, 9]);
  assert.deepEqual([...half(rows, 2, 4, 4).px], [25, 65]);
});

test("a hand is followed to a fraction of a pixel, in any direction", () => {
  const [x, y] = [150, 90];
  const from = picture(x, y);
  for (const [dx, dy] of [[0, 0], [0.7, -0.4], [6.3, 2.2], [-14.6, 9.1], [24, -17]]) {
    const m = followed(from, picture(x + dx, y + dy), x, y);
    assert.ok(Math.hypot(m.dx - dx, m.dy - dy) < 0.25, `${dx},${dy} became ${m.dx.toFixed(2)},${m.dy.toFixed(2)}`);
    assert.ok(m.doubt < 0.15, `doubt ${m.doubt.toFixed(2)} at ${dx},${dy}`);
  }
});

test("a guess finds a hand that moves too fast for the search alone", () => {
  const m = followed(picture(90, 90), picture(150, 84), 90, 90, [52, 0]);
  assert.ok(Math.hypot(m.dx - 60, m.dy + 6) < 1, `${m.dx.toFixed(2)},${m.dy.toFixed(2)}`);
});

test("brighter light and a smear do not lose it", () => {
  const m = followed(picture(150, 90), picture(162, 90, { light: 25, blur: 10 }), 150, 90);
  assert.ok(Math.hypot(m.dx - 12, m.dy) < 1.6, `${m.dx.toFixed(2)},${m.dy.toFixed(2)}`);
});

test("it says so when the hand is gone, or was never more than a plain wall", () => {
  const empty = picture(-200, 90);
  assert.ok(followed(picture(150, 90), empty, 150, 90).doubt > 0.5);
  const wall: Grey = { w: 320, h: 180, px: new Uint8Array(320 * 180).fill(90) };
  assert.equal(followed(wall, wall, 150, 90).doubt, 1);
});

test("a hand at the edge of the picture is no trouble", () => {
  const m = followed(picture(8, 170), picture(12, 168), 8, 170);
  assert.ok(Number.isFinite(m.dx + m.dy + m.doubt));
});
