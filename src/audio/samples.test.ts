import assert from "node:assert/strict";
import { test } from "node:test";
import { build, RATE, rootsOf, SAMPLES } from "./samples.ts";

const WINDOW = (RATE * 0.7) | 0;
const hann = Float64Array.from({ length: WINDOW }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / WINDOW));

/** How strongly a sound holds one pitch, in a window of it. */
function strength(d: Float32Array, f: number, from: number) {
  const [turnRe, turnIm] = [Math.cos((2 * Math.PI * f) / RATE), Math.sin((2 * Math.PI * f) / RATE)];
  let [a, b, re, im] = [1, 0, 0, 0];
  const n = Math.min(WINDOW, d.length - from);
  for (let i = 0; i < n; i++) {
    const v = d[from + i] * hann[i];
    re += v * a;
    im += v * b;
    [a, b] = [a * turnRe - b * turnIm, a * turnIm + b * turnRe];
  }
  return Math.hypot(re, im);
}

/**
 * How far a sound is from a pitch, in cents. Its first partial may be weak, so the first
 * three vote. A struck note is where it is strongest. A held one sways, which spreads it
 * to both sides: its pitch is the middle of that, over the whole round.
 */
function offBy(d: Float32Array, f: number, held: boolean) {
  const starts = held ? [0, 1, 2, 3].map((i) => i * WINDOW) : [0];
  const range = held ? 60 : 30;
  let [best, at, sum, all] = [0, 0, 0, 0];
  for (let c = -range; c <= range; c += held ? 10 : 2) {
    let s = 0;
    for (const from of starts) for (const n of [1, 2, 3]) s += strength(d, f * n * 2 ** (c / 1200), from) ** 2;
    if (s > best) [best, at] = [s, c];
    sum += s * c;
    all += s;
  }
  return held ? sum / all : at;
}

test("the measure of pitch notices a note that is a tenth of a tone off", () => {
  for (const [name, midi] of [["piano", 60], ["violin", 72], ["choir", 66]] as const) {
    const { channels, loop } = build(name, midi);
    const f = 440 * 2 ** ((midi - 69) / 12);
    for (const wrong of [-20, 20]) {
      const cents = offBy(channels[0], f * 2 ** (wrong / 1200), loop);
      assert.ok(cents * -wrong > 0 && Math.abs(cents) > 8, `${name} moved ${wrong}: read ${cents.toFixed(1)}`);
    }
  }
});

for (const name of SAMPLES)
  test(`${name}: every built note is in tune, clean and as loud as the others`, () => {
    for (const midi of rootsOf(name)) {
      const { channels, loop } = build(name, midi);
      const d = channels[0];
      const f = 440 * 2 ** ((midi - 69) / 12);
      let peak = 0;
      let sum = 0;
      for (const v of d) {
        peak = Math.max(peak, Math.abs(v));
        sum += v * v;
      }
      assert.ok(Number.isFinite(sum) && peak > 0.3 && peak < 1.6, `${midi}: peak ${peak}`);

      const cents = offBy(d, f, loop);
      assert.ok(Math.abs(cents) <= 8, `${midi}: ${cents.toFixed(1)} cents off`);

      if (loop) {
        // The step from the end to the start is no bigger than the steps inside.
        let most = 0;
        for (let i = 1; i < d.length; i++) most = Math.max(most, Math.abs(d[i] - d[i - 1]));
        assert.ok(Math.abs(d[0] - d[d.length - 1]) <= most, `${midi}: a click where it goes round`);
      } else assert.ok(Math.abs(d[d.length - 1]) < 0.001, `${midi}: ends in silence`);
    }
  });
