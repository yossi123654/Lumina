import assert from "node:assert/strict";
import { test } from "node:test";
import { force, SKIN, STRING, SYNTH } from "../audio/voices.ts";
import { INSTRUMENTS } from "../instruments.ts";
import { WORLDS } from "../worlds.ts";
import { LOOP_BEATS, Looper } from "./looper.ts";
import { chord, columnAt, columnsFor, keyColumn, notesFor, step } from "./scale.ts";
import { Transport } from "./transport.ts";

test("steps run through the octaves, both ways", () => {
  const minor = [0, 3, 5, 7, 10];
  assert.equal(step(57, minor, 0), 57);
  assert.equal(step(57, minor, 5), 69);
  assert.equal(step(57, minor, -1), 55);
});

test("every note on every screen is in the world's key, and rises to the right", () => {
  for (const world of WORLDS)
    for (const width of [360, 820, 1920, 3840])
      for (const { id: inst, role } of INSTRUMENTS) {
        if (role === "drums") continue;
        const cols = columnsFor(inst, width);
        const key = role === "chords" ? world.mode : world.scale;
        let before = 0;
        for (let c = 0; c < cols; c++) {
          const notes = notesFor(world, inst, cols, c);
          for (const n of notes) {
            assert.ok(key.includes((((n - world.root) % 12) + 12) % 12), `${world.id} ${inst} ${n}`);
            assert.ok(n >= 28 && n <= 103, `${world.id} ${inst} ${n} can be heard`);
          }
          const mean = notes.reduce((a, b) => a + b, 0) / notes.length;
          assert.ok(mean > before, `${world.id} ${inst} column ${c} rises`);
          before = mean;
        }
      }
});

test("chords have three different notes", () => {
  for (const world of WORLDS)
    for (const d of [...world.chordRow, ...world.bars]) assert.equal(new Set(chord(world, d, 53)).size, 3);
});

test("the edges of the screen are its first and last columns", () => {
  assert.equal(columnAt(-0.1, 8), 0);
  assert.equal(columnAt(1, 8), 7);
});

test("each computer key has a column of its own, next to its neighbour's", () => {
  for (let cols = 6; cols <= 24; cols++) {
    const all = Array.from({ length: 20 }, (_, i) => keyColumn(i, cols));
    const some = all.filter((c) => c !== undefined);
    some.forEach((c, i) => assert.equal(c, some[0] + i));
    assert.ok(some.every((c) => c >= 0 && c < cols));
    assert.equal(some.length, Math.min(cols, 20), `${cols} columns`);
    if (cols <= 20) assert.equal(all[0], 0);
  }
  assert.equal(keyColumn(0, 24), 2);
  assert.equal(keyColumn(10, 8), undefined);
});

test("playing lower is softer, and the usual height as loud as ever", () => {
  for (const [touch, before] of [[STRING, 0.848], [SKIN, 0.86], [SYNTH, 1]] as const) {
    assert.ok(Math.abs(force(touch, 0.6) - before) < 1e-9);
    for (let y = 0; y < 1; y += 0.05) assert.ok(force(touch, y + 0.05) > force(touch, y), `${touch} at ${y}`);
  }
  assert.ok(force(STRING, 0) < 0.45);
});

test("the beat carries on when the tempo changes", () => {
  const t = new Transport(120);
  t.start(10);
  assert.equal(t.beatAt(12), 4);
  t.setBpm(60, 4);
  assert.equal(t.beatAt(12), 4);
  assert.equal(t.beatAt(13), 5);
  assert.equal(t.timeAt(5), 13);
});

function played(...beats: number[]) {
  const l = new Looper();
  l.record();
  beats.forEach((b, i) => {
    l.begin(`${i}`, "piano", 8, 0.5, 0.5, b);
    l.end(`${i}`, b + 0.2);
  });
  return l;
}

test("a loop snaps to the grid and comes back every four bars, once", () => {
  const l = played(3.9);
  l.stop(5);
  assert.equal(l.due(3.95, 4.2).length, 0, "not right after it was played");
  let times: number[] = [];
  for (let b = 4; b < 4 + LOOP_BEATS * 3; b += 0.17) times = times.concat(l.due(b, b + 0.17).map((d) => d.beat));
  assert.deepEqual(times, [20, 36, 52]);
});

test("a touch just before the loop's end lands on its start", () => {
  const l = played(15.95);
  l.stop(17);
  assert.equal(l.layers[0][0].start, 0);
});

test("recording nothing leaves nothing", () => {
  const l = new Looper();
  l.record();
  l.stop(4);
  assert.equal(l.layers.length, 0);
  assert.equal(l.canUndo, false);
});

test("undo takes back a layer, and a clear", () => {
  const l = played(1);
  l.stop(2);
  l.record();
  l.begin("b", "bass", 8, 0.1, 0.5, 3);
  l.stop(4);
  assert.equal(l.layers.length, 2);
  l.clear();
  assert.equal(l.count, 0);
  l.undo();
  assert.equal(l.layers.length, 2);
  l.undo();
  assert.equal(l.layers.length, 1);
  l.undo();
  assert.equal(l.layers.length, 0);
});

test("a finger still down when recording stops is kept", () => {
  const l = new Looper();
  l.record();
  l.begin("a", "chords", 7, 0.2, 0.5, 0);
  l.move("a", 0.4, 0.5, 1);
  l.stop(2);
  assert.equal(l.layers[0][0].length, 2);
  assert.equal(l.layers[0][0].points.length, 2);
});

test("a part counts as looped only once it is heard again", () => {
  const l = new Looper();
  l.record();
  l.begin("a", "drums", 6, 0.1, 0.5, 5);
  l.end("a", 5.2);
  assert.equal(l.has("drums", 5.25), false);
  assert.equal(l.has("drums", 20.75), false);
  assert.equal(l.has("drums", 21), true);
  assert.equal(l.has("bass", 21), false);
  assert.equal(l.due(20.9, 21.1)[0].beat, 21);
});

test("a slide keeps its last note, however quickly it came", () => {
  const l = new Looper();
  l.record();
  l.begin("a", "piano", 10, 0.05, 0.5, 0);
  l.move("a", 0.55, 0.5, 1);
  l.move("a", 0.85, 0.5, 1.01);
  l.move("a", 0.87, 0.5, 1.02);
  l.move("a", 0.88, 0.7, 1.025);
  l.end("a", 1.026);
  const { points } = l.layers[0][0];
  assert.deepEqual(points.map((p) => p.x), [0.05, 0.55, 0.85, 0.88]);
  assert.equal(points.at(-1)!.y, 0.7);
});

test("small movements are thinned out", () => {
  const l = new Looper();
  l.record();
  l.begin("a", "piano", 10, 0.51, 0.5, 0);
  for (let i = 1; i <= 100; i++) l.move("a", 0.51, 0.5 + i / 1000, i / 100);
  l.end("a", 1);
  assert.ok(l.layers[0][0].points.length < 36);
  assert.equal(l.layers[0][0].points.at(-1)!.y, 0.6);
});

test("without a beat to hear, a touch stays where it was played", () => {
  const l = new Looper();
  l.record();
  l.begin("a", "piano", 8, 0.5, 0.5, 17.1, false);
  l.end("a", 17.3);
  l.stop(18);
  assert.ok(Math.abs(l.layers[0][0].start - 1.1) < 1e-9);
  assert.equal(l.due(17.05, 17.7).length, 0);
  const [{ beat }] = l.due(33, 33.2);
  assert.ok(Math.abs(beat - 33.1) < 1e-9);
});

test("a finger held for the whole loop finds the repeat it has missed", () => {
  for (const [held, began] of [[15.95, 16], [18, 16], [40, 32]]) {
    const l = new Looper();
    l.record();
    const g = l.begin("a", "chords", 7, 0.2, 0.5, 0)!;
    l.end("a", held);
    assert.equal(l.late(g, held + 0.2), began, `held for ${held}`);
    l.undo();
    assert.equal(l.late(g, held + 0.2), undefined);
  }
  const short = new Looper();
  short.record();
  const g = short.begin("a", "chords", 7, 0.2, 0.5, 0)!;
  short.end("a", 8);
  assert.equal(short.late(g, 8.2), undefined);
});

test("undo while recording drops what is being played, finger and all", () => {
  const l = played(1);
  l.stop(2);
  l.record();
  l.begin("a", "bass", 8, 0.1, 0.5, 3);
  l.end("a", 3.5);
  l.begin("b", "bass", 8, 0.1, 0.5, 4);
  l.undo();
  l.end("b", 5);
  assert.equal(l.recording, false);
  assert.equal(l.count, 1);
  assert.equal(l.layers[0][0].inst, "piano");
});

test("clear while recording can be taken back, without the finger still down", () => {
  const l = played(1);
  l.begin("held", "bass", 8, 0.1, 0.5, 2);
  l.clear();
  l.end("held", 3);
  assert.equal(l.recording, false);
  assert.equal(l.count, 0);
  l.undo();
  assert.equal(l.count, 1);
});

test("clear while recording nothing leaves nothing to undo", () => {
  const l = new Looper();
  l.record();
  l.clear();
  assert.equal(l.canUndo, false);
  const two = played(1);
  two.stop(2);
  two.record();
  two.clear();
  two.undo();
  assert.equal(two.count, 1);
  two.undo();
  assert.equal(two.canUndo, false);
});

test("a saved loop comes back with undo, and plays at once", () => {
  const l = played(300, 301.123456);
  l.begin("s", "violin", 18, 1 / 3, 1.2, 302, false);
  l.move("s", 0.9, 0.4, 303);
  l.stop(304);
  const text = JSON.stringify(l.save());
  assert.ok(!/\d\.\d{4}/.test(text), text);

  const next = new Looper();
  assert.equal(next.load(JSON.parse(text)), true);
  assert.equal(next.count, 0, "silent until asked for");
  next.undo();
  assert.equal(next.count, 3);
  assert.equal(JSON.stringify(next.save()), text);
  assert.equal(next.due(0, LOOP_BEATS).length, 3);
  assert.equal(next.has("melody", 0), true);
});

test("once something new is recorded, undo no longer reaches the loop of an earlier visit", () => {
  const l = new Looper();
  l.load({ layers: [[{ inst: "piano", cols: 8, start: 1, length: 1, points: [[0, 0.5, 0.5]] }]] });
  assert.equal(l.canUndo, true);
  l.record();
  l.stop(1);
  assert.equal(l.canUndo, true, "recording nothing leaves it there");
  l.record();
  l.begin("a", "bass", 8, 0.1, 0.5, 3);
  l.end("a", 4);
  l.stop(5);
  l.undo();
  assert.equal(l.count, 0);
  assert.equal(l.canUndo, false);
});

test("only finished recordings are saved", () => {
  const l = played(1);
  assert.deepEqual(l.save(), { layers: [] });
  l.stop(2);
  l.record();
  l.begin("a", "bass", 8, 0.1, 0.5, 3);
  l.end("a", 4);
  assert.equal((l.save() as { layers: unknown[] }).layers.length, 1);
});

test("damaged loops are refused and change nothing", () => {
  const good = { inst: "piano", cols: 8, start: 1, length: 1, points: [[0, 0.5, 0.5], [0.5, 0.6, 0.5]] };
  const load = (data: unknown) => {
    const l = new Looper();
    const done = l.load(data);
    assert.equal(l.canUndo, done);
    return done;
  };
  assert.equal(load({ layers: [[good]] }), true);
  for (const wrong of [
    { inst: "kazoo" }, { inst: "constructor" }, { cols: 0 }, { cols: 7.5 }, { cols: 99 }, { start: 16 }, { start: -1 }, { start: NaN },
    { length: 0 }, { length: 17 }, { length: "1" }, { points: [] }, { points: [[1, 0.5, 0.5]] }, { points: [[0, 0.5]] },
    { points: [[0, 0.5, 2]] }, { points: [null] }, { points: [[0, 0.5, 0.5], [2, 0, 0], [1, 0, 0]] },
  ])
    assert.equal(load({ layers: [[good], [{ ...good, ...wrong }]] }), false, JSON.stringify(wrong));
  for (const wrong of [undefined, null, 3, "x", [], {}, { layers: {} }, { layers: [] }, { layers: [[]] }, { layers: [[null]] }])
    assert.equal(load(wrong), false, JSON.stringify(wrong));
  assert.equal(load({ layers: [Array(300).fill(good), Array(300).fill(good)] }), false);
});
