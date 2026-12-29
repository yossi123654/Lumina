import assert from "node:assert/strict";
import { test } from "node:test";
import { type World, WORLDS } from "../worlds.ts";
import { type Event, plan } from "./band.ts";
import { chord } from "./scale.ts";

const BAR = 16;
const FORM = 16 * BAR;
type Kind<K extends Event["kind"]> = Extract<Event, { kind: K }>;

/** Everything of one kind in the first bars, with the sixteenth it falls on. */
function all<K extends Event["kind"]>(world: World, kind: K, seed = 7, until = FORM * 4) {
  const out: (Kind<K> & { s: number })[] = [];
  for (let s = 0; s < until; s++)
    for (const e of plan(world, s, seed)) if (e.kind === kind) out.push({ ...(e as Kind<K>), s });
  return out;
}
const pitch = (n: number) => ((n % 12) + 12) % 12;

test("the band plays the same for the same seed, and differently for another", () => {
  for (const w of WORLDS) {
    assert.deepEqual(all(w, "drum"), all(w, "drum"));
    assert.notDeepEqual(all(w, "twinkle", 1), all(w, "twinkle", 2));
  }
});

test("every note of the band is in the world's key", () => {
  for (const w of WORLDS) {
    const key = w.mode.map((n) => pitch(w.root + n));
    const notes = [...all(w, "bass").map((e) => e.note), ...all(w, "pad").flatMap((e) => e.notes)];
    for (const n of notes) assert.ok(key.includes(pitch(n)) && n >= 28, `${w.id} ${n}`);
  }
});

test("sparkling notes belong to the chord under them, a few at a time", () => {
  for (const w of WORLDS) {
    const bars = new Map<number, number>();
    for (const e of all(w, "twinkle")) {
      const bar = Math.floor(e.s / BAR);
      assert.ok(chord(w, w.bars[bar % 4], 53).map(pitch).includes(pitch(e.note)), `${w.id} ${e.note}`);
      assert.ok(e.x > 0 && e.x < 1 && e.y >= 0.45 && e.y <= 0.9);
      bars.set(bar, (bars.get(bar) ?? 0) + 1);
    }
    for (const n of bars.values()) assert.ok(n >= 2 && n <= 4, `${w.id} ${n}`);
    assert.ok(bars.size > 6 && bars.size < 34, `${w.id} sparkles in ${bars.size} of 64 bars`);
  }
});

test("the drums are never louder than they were, and leave room", () => {
  const most: Record<string, number> = { kick: 0.42, snare: 0.252, hat: 0.21, tom: 0.252 };
  for (const w of WORLDS) {
    const hits = all(w, "drum");
    for (const h of hits) assert.ok(h.level > 0 && h.level <= most[h.drum], `${w.id} ${h.drum} ${h.level}`);
    const plain = [w.beat.kick, w.beat.snare, w.beat.hat].join("").replaceAll(".", "").length * 64;
    assert.ok(hits.length < plain * 1.3 && hits.length > plain * 0.7, `${w.id} ${hits.length} of ${plain}`);
    assert.ok(new Set(hits.filter((h) => h.drum === "kick").map((h) => h.level)).size > 8, "no two hits alike");
  }
});

test("the light beats exactly when the kick does, and one bar goes without", () => {
  for (const w of WORLDS) {
    const kicks = all(w, "drum").filter((h) => h.drum === "kick").map((h) => h.s);
    assert.deepEqual(all(w, "pulse").map((p) => p.s), kicks);
    const bars = new Set(kicks.map((s) => Math.floor(s / BAR) % 16));
    assert.equal(bars.size, 15, w.id);
  }
});

test("a roll leads into the second half and back to the start", () => {
  for (const w of WORLDS) {
    const toms = all(w, "drum").filter((h) => h.drum === "tom");
    assert.deepEqual([...new Set(toms.map((h) => Math.floor(h.s / BAR) % 16))], [7, 15], w.id);
  }
});

test("the chords follow the world's bars, and sit higher every other round", () => {
  for (const w of WORLDS) {
    const pads = all(w, "pad");
    pads.forEach((p, bar) => {
      assert.equal(p.s, bar * BAR);
      assert.deepEqual(p.notes.map(pitch).sort(), chord(w, w.bars[bar % 4], 53).map(pitch).sort());
    });
    const sum = (n: number[]) => n.reduce((a, b) => a + b, 0);
    for (let b = 0; b < 4; b++) assert.ok(sum(pads[b + 4].notes) > sum(pads[b].notes), `${w.id} bar ${b}`);
  }
});

test("the bass says the root on the bar, and only leads on softly", () => {
  for (const w of WORLDS) {
    const bass = all(w, "bass");
    for (const e of bass) {
      const root = w.root + w.mode[w.bars[Math.floor(e.s / BAR) % 4]];
      if (e.s % BAR === 14) assert.ok(e.level < 0.42);
      else {
        assert.equal(pitch(e.note), pitch(root));
        assert.equal(e.level, 0.42);
      }
    }
    assert.equal(bass.filter((e) => e.s % BAR === 0).length, 64);
  }
});
