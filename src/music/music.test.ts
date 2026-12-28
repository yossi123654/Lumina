import assert from "node:assert/strict";
import { test } from "node:test";
import { INSTRUMENTS } from "../instruments.ts";
import { WORLDS } from "../worlds.ts";
import { LOOP_BEATS, Looper } from "./looper.ts";
import { chord, columnAt, columnsFor, notesFor, step } from "./scale.ts";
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
