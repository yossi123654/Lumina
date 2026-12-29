import assert from "node:assert/strict";
import { test } from "node:test";
import { Pace } from "./pace.ts";

/** Draws for so many seconds, each frame as long as the light at that moment makes it. */
function draw(pace: Pace, seconds: number, tier: number, frame: (tier: number, now: number) => number) {
  const steps: { at: number; tier: number }[] = [];
  for (let now = 0; now < seconds; ) {
    const dt = frame(tier, now);
    now += dt;
    const by = pace.step(dt, tier);
    if (by) steps.push({ at: now, tier: (tier += by) });
  }
  return { tier, steps };
}

test("a screen of 60 or 50 pictures a second keeps its light", () => {
  for (const hz of [60, 50]) assert.deepEqual(draw(new Pace(), 120, 1, () => 1 / hz).steps, []);
});

test("a slow screen gets its light back after one trial, and is not tried again", () => {
  const { steps } = draw(new Pace(), 300, 1, () => 1 / 30);
  assert.deepEqual(steps.map((s) => s.tier), [0, 1]);
});

test("on a slow screen, a computer that falls further behind still gets simpler light", () => {
  const pace = new Pace();
  draw(pace, 60, 2, () => 1 / 30);
  const { tier, steps } = draw(pace, 60, 2, (t) => (t === 2 ? 1 / 15 : 1 / 30));
  assert.equal(tier, 1);
  assert.equal(steps.length, 1);
});

test("simpler light that helps is kept", () => {
  assert.equal(draw(new Pace(), 120, 2, (t) => [1 / 60, 1 / 40, 1 / 22][t]).tier, 0);
});

test("the slowest computers do not wait longest", () => {
  for (const fps of [10, 5]) {
    const { steps } = draw(new Pace(), 60, 1, (t) => (t ? 1 : 0.4) / fps);
    assert.ok(steps[0].at < 7, `${fps} a second waited ${steps[0].at.toFixed(1)} s`);
    assert.equal(steps.length, 1);
  }
  const { steps } = draw(new Pace(), 60, 1, (t) => (t ? 0.5 : 0.2));
  assert.ok(steps[0].at < 9, `2 a second waited ${steps[0].at.toFixed(1)} s`);
});

test("single long gaps say nothing", () => {
  let n = 0;
  assert.deepEqual(draw(new Pace(), 120, 1, () => (++n % 40 ? 1 / 60 : 0.9)).steps, []);
});

test("excused frames are not measured", () => {
  const pace = new Pace();
  const { steps } = draw(pace, 30, 1, () => {
    pace.excuse();
    return 0.1;
  });
  assert.deepEqual(steps, []);
});

test("better light from elsewhere ends a trial", () => {
  const pace = new Pace();
  let tier = 2;
  while (tier === 2) tier += pace.step(1 / 30, tier);
  pace.better();
  assert.deepEqual(draw(pace, 60, 2, () => 1 / 60).steps, []);
});

test("a slow spell at first does not hide a real one later", () => {
  const pace = new Pace();
  assert.equal(draw(pace, 60, 1, () => 1 / 30).tier, 1);
  draw(pace, 10, 1, () => 1 / 60);
  const { tier, steps } = draw(pace, 60, 1, (t) => (t ? 1 / 30 : 1 / 60));
  assert.equal(tier, 0);
  assert.equal(steps.length, 1);
});
