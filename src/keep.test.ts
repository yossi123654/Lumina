import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { keepChoice, keepLoop, keptChoice, keptLoop } from "./keep.ts";
import { WORLDS } from "./worlds.ts";

const FIRST = { world: WORLDS[0], inst: "synth", backing: true };
let kept: Map<string, string>;
let full = false;

beforeEach(() => {
  kept = new Map();
  full = false;
  const localStorage = {
    getItem: (name: string) => kept.get(name) ?? null,
    setItem(name: string, text: string) {
      if (full) throw new Error("full");
      kept.set(name, text);
    },
  };
  Object.defineProperty(globalThis, "localStorage", { value: localStorage, configurable: true });
});

test("a first visit begins with the first world, the synth and the band", () => {
  assert.deepEqual(keptChoice(), FIRST);
  assert.equal(keptLoop(), null);
});

test("world, instrument, band and loop come back", () => {
  const choice = { world: WORLDS[2], inst: "harp", backing: false } as const;
  keepChoice(choice);
  assert.deepEqual(keptChoice(), choice);
  keepLoop([[{ inst: "harp", start: 1.25 }]]);
  assert.deepEqual(keptLoop(), [[{ inst: "harp", start: 1.25 }]]);
});

test("what is damaged or no longer known is as on a first visit", () => {
  for (const text of ["{", "null", "7", '"x"', "[]", '{"world":"gone","inst":"kazoo","backing":3}']) {
    for (const name of ["lumina-choice", "lumina-loop"]) kept.set(name, text);
    assert.deepEqual(keptChoice(), FIRST, text);
    assert.doesNotThrow(keptLoop);
  }
});

test("without storage, or without room in it, playing goes on", () => {
  keepLoop([1]);
  full = true;
  assert.doesNotThrow(() => keepLoop([1, 2]));
  assert.deepEqual(keptLoop(), [1]);
  Object.defineProperty(globalThis, "localStorage", {
    get() {
      throw new Error("forbidden");
    },
    configurable: true,
  });
  assert.deepEqual(keptChoice(), FIRST);
  assert.doesNotThrow(() => keepChoice(keptChoice()));
});
