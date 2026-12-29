import "./style.css";
import { Air, type Trouble } from "./air/air.ts";
import type { Seen } from "./air/watcher.ts";
import { Engine } from "./audio/engine.ts";
import { type Inst, INSTRUMENTS, instrument } from "./instruments.ts";
import { handOver, keepChoice, keepLoop, keptChoice, keptLoop, savesAlone } from "./keep.ts";
import { Lights } from "./light/lights.ts";
import { columnsFor, DRUMS, keyColumn } from "./music/scale.ts";
import { Controls } from "./ui.ts";

/** Left alone this long with no loop playing, the screen goes back to its title. */
const REST_MS = 90_000;
/** A sound file ends by itself when nobody has played for this long, even while a loop goes on. */
const TAPE_MS = 600_000;
/** The columns show themselves for a moment, then leave the picture alone. */
const GUIDE_MS = 2600;
/** Hands in the air aim less finely than fingers: they get as many notes as a page this wide. */
const AIR_WIDTH = 1150;
const TROUBLES: Record<Trouble, string> = {
  refused: "The camera is blocked. Allow it next to the page's address, then try again.",
  none: "No camera was found. If yours folds away, open it, then try again.",
  taken: "Another app is using the camera. Close it there, then try again.",
  broken: "The camera could not be started. Load the page again to try once more.",
};
/** Two rows of the keyboard, by place and not by letter, so that they are rows on any. */
const KEYS = [
  "KeyA", "KeyS", "KeyD", "KeyF", "KeyG", "KeyH", "KeyJ", "KeyK", "KeyL", "Semicolon",
  "KeyQ", "KeyW", "KeyE", "KeyR", "KeyT", "KeyY", "KeyU", "KeyI", "KeyO", "KeyP",
];
/** Choose an instrument, in the menu's order. */
const DIGITS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0", "-", "="];

const canvas = document.getElementById("stage") as HTMLCanvasElement;
const dock = document.getElementById("dock")!;
const invite = document.getElementById("invite")!;

function run(stage: Lights) {
  const engine = new Engine();
  const kept = keptChoice();
  if (kept.world !== engine.world) {
    engine.setWorld(kept.world);
    stage.setWorld(kept.world.id);
  }
  engine.setBacking(kept.backing);
  engine.wish(kept.inst);
  /** The loop of the last visit waits behind Undo: it surprises nobody. */
  const restored = engine.looper.load(keptLoop());
  const controls = new Controls(
    engine,
    {
      world(w) {
        engine.setWorld(w);
        stage.setWorld(w.id);
        remember();
      },
      inst(i) {
        remember();
        void show(i);
      },
      band: remember,
      loop: () => keepLoop(engine.looper.save()),
      tape: Engine.canTape ? () => void tape() : undefined,
      air: Air.possible ? () => void playInAir() : undefined,
    },
    kept.inst,
  );
  function remember() {
    keepChoice({ world: engine.world, inst: controls.inst, backing: engine.backing });
  }
  const air = Air.possible
    ? new Air(
        follow,
        (why) => {
          cameraOff();
          tell(TROUBLES[why], 8000);
        },
        cameraAway,
      )
    : undefined;
  const held = new Map<string, ReturnType<Engine["touch"]> | null>();
  let touched = performance.now();
  /** When somebody last played. A loop that goes on alone does not count. */
  let played = touched;
  let resting = false;
  let guided = 0;
  /** Where the first touch was: the greeting comes from there. */
  let first: [number, number] = [0.5, 0.6];

  const width = () => (air?.on ? Math.min(innerWidth, AIR_WIDTH) : innerWidth);
  function measure() {
    stage.cols = columnsFor(controls.inst, width());
  }
  addEventListener("resize", measure);
  measure();
  // Once the title is up, and before the first touch, which should be heard at once.
  setTimeout(() => engine.prepare(), 250);

  /** A chosen instrument introduces itself: three notes, seen and heard. */
  async function show(inst: Inst) {
    measure();
    guided = performance.now() + GUIDE_MS;
    if (!engine.running) return;
    await Promise.race([engine.ready(inst), new Promise((r) => setTimeout(r, 1500))]);
    if (controls.inst !== inst || held.size) return;
    const { role, sound } = instrument(inst);
    const cols = stage.cols;
    const middle = Math.floor(cols / 2) - 2;
    const notes = role === "chords" ? [middle + 2] : role === "drums" ? [0, 3, DRUMS.drums.length - 2] : [middle, middle + 2, middle + 4];
    const gap = sound?.swell ? 300 : 150;
    notes.forEach((col, i) =>
      setTimeout(() => {
        const key = `show${i}`;
        const [x, y] = [(col + 0.5) / cols, 0.6];
        const note = engine.touch(key, inst, width(), x, y, false);
        stage.down(key, x, y, inst, cols, 0.8);
        setTimeout(() => {
          note.end();
          stage.up(key);
        }, gap * 1.4);
      }, i * gap),
    );
  }

  // ---- Fingers

  function down(key: string, x: number, y: number) {
    touched = performance.now();
    if (resting) wakeUp();
    engine.wake();
    const cols = columnsFor(controls.inst, width());
    // Sound first: it is the one that must not wait.
    held.set(key, engine.running ? engine.touch(key, controls.inst, width(), x, y) : null);
    stage.down(key, x, y, controls.inst, cols);
    document.body.classList.toggle("playing", engine.running);
  }
  function move(key: string, x: number, y: number) {
    if (!held.has(key)) return;
    touched = performance.now();
    held.get(key)?.move(x, y);
    stage.move(key, x, y);
  }
  function up(key: string) {
    if (!held.has(key)) return;
    held.get(key)?.end();
    held.delete(key);
    stage.up(key);
    if (!held.size) document.body.classList.remove("playing");
  }
  function letGo() {
    sounded.clear();
    for (const key of [...held.keys()]) up(key);
  }

  const place = (e: PointerEvent): [number, number] => [
    Math.min(Math.max(e.clientX / innerWidth, 0), 1),
    Math.min(Math.max(1 - e.clientY / innerHeight, 0), 1),
  ];
  canvas.addEventListener("pointerdown", (e) => {
    if (e.button) return;
    e.preventDefault();
    controls.open(false);
    down(`p${e.pointerId}`, ...place(e));
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // Already lifted: its pointerup is on the way.
    }
  });
  canvas.addEventListener("pointermove", (e) => move(`p${e.pointerId}`, ...place(e)));
  canvas.addEventListener("pointerup", (e) => {
    first = place(e);
    up(`p${e.pointerId}`);
  });
  // Browsers let sound out when a finger lifts, not when it lands, and each at its own event.
  for (const type of ["pointerup", "touchend", "click"] as const)
    canvas.addEventListener(type, () => {
      if (engine.running) engine.wake();
      else engine.open();
    });
  for (const type of ["pointercancel", "lostpointercapture"] as const)
    canvas.addEventListener(type, (e) => up(`p${e.pointerId}`));
  for (const type of ["contextmenu", "selectstart", "dragstart", "gesturestart"])
    document.addEventListener(type, (e) => e.preventDefault());

  addEventListener("keydown", (e) => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    const onButton = document.activeElement instanceof HTMLButtonElement;
    const i = KEYS.indexOf(e.code);
    const digit = DIGITS.indexOf(e.key);
    if (!engine.running) {
      if (i >= 0 || e.code === "Space" || e.code === "Enter") engine.open();
      return;
    }
    if (digit >= 0 || e.code === "Space") {
      touched = performance.now();
      if (resting) {
        wakeUp();
        // As on the first title, it only wakes the screen.
        if (e.code === "Space") return e.preventDefault();
      }
    }
    if (e.code === "Escape") controls.open(false);
    else if (digit >= 0) controls.choose(INSTRUMENTS[digit].id);
    else if (i >= 0) {
      const cols = columnsFor(controls.inst, width());
      const col = keyColumn(i, cols);
      if (col === undefined) return;
      controls.open(false);
      // Left in focus, a button would take the space bar, which records.
      if (document.activeElement instanceof HTMLButtonElement) document.activeElement.blur();
      down(e.code, (col + 0.5) / cols, 0.62);
    } else if (e.code === "Space" && !onButton) {
      e.preventDefault();
      controls.record();
    }
  });
  addEventListener("keyup", (e) => up(e.code));
  addEventListener("blur", letGo);

  // ---- Hands in the air

  const hands = new Map<string, { closed: boolean; over?: HTMLButtonElement }>();
  /** Hands that were lost while they sounded. One that is found again plays on. */
  const sounded = new Set<string>();
  /** The camera is on, and the hands can be seen. */
  let watching = false;
  /** It went away by itself, and may come back. */
  let away = false;
  /** Whether a hand was seen since. */
  let met = false;
  let patience: ReturnType<typeof setTimeout> | undefined;

  async function playInAir() {
    if (!air) return;
    if (air.on) {
      air.stop();
      cameraOff();
      controls.hint("The camera is off.", 2000);
      return;
    }
    controls.camera(true);
    controls.hint("Getting ready. Allow the camera if you are asked.", 90_000);
    try {
      const starting = air.start();
      measure();
      if (!(await starting)) return;
      [watching, met] = [true, false];
      guided = performance.now() + GUIDE_MS;
      controls.hint("Show the camera an open hand.", 12_000);
      patience = setTimeout(() => {
        if (!met && !away) controls.hint("No hand in sight yet. Is the camera open, and is there enough light?", 9000);
      }, 13_000);
    } catch (why) {
      cameraOff();
      controls.hint(TROUBLES[why as Trouble], 8000);
    }
  }
  function cameraOff() {
    watching = away = false;
    sounded.clear();
    clearTimeout(patience);
    controls.camera(false);
    measure();
    if (resting) asks();
  }
  function cameraAway(on: boolean) {
    away = on;
    sounded.clear();
    controls.camera(!on, on);
    if (resting) asks();
    if (on) controls.hint("The camera went away. Waiting for it.", 6000);
    else controls.hint("The camera is back.", 2500);
  }

  /** A hand that closes touches the screen where it is, or presses the button there. */
  function follow(seen: readonly Seen[]) {
    for (const key of hands.keys()) {
      if (seen.some((s) => s.key === key)) continue;
      if (held.has(key)) sounded.add(key);
      up(key);
      hands.delete(key);
    }
    const pressed: HTMLButtonElement[] = [];
    for (const { key, x, y, on, joints } of seen) {
      // One that comes in closed is silent until it opens, unless it was playing a moment ago.
      const h = hands.get(key) ?? { closed: on && !sounded.has(key) };
      sounded.delete(key);
      hands.set(key, h);
      touched = performance.now();
      if (resting) wakeUp();
      if (!met) controls.hint("Close your hand to play, open it to stop.", 7000);
      met = true;
      stage.hand(key, x, y, joints, on);
      if (!on) {
        if (h.closed) up(key);
        h.over = controls.near(x, y);
      } else if (h.closed) move(key, x, y);
      else if (h.over) pressed.push(h.over);
      else {
        controls.leave();
        down(key, x, y);
      }
      h.closed = on;
    }
    controls.point(new Set([...hands.values()].flatMap((h) => h.over ?? [])));
    // Last: one of them may switch the camera off.
    for (const b of pressed) controls.press(b);
  }

  // ---- The sound as a file

  let taped = false;
  /** It is being closed: a new one has to wait for that. */
  let ending = false;
  /** A file that is not saved yet, and whether the player closed the question once. */
  let unsaved: File | undefined;
  let refused = false;
  /** What happened while nobody could read it. */
  const news: string[] = [];

  /** The button: begins a file, ends it, or saves one that still waits. */
  async function tape() {
    if (ending) return;
    if (unsaved) return save(unsaved);
    if (taped) return endTape(true);
    taped = engine.startTape();
    if (taped) controls.hint("All you hear now goes to a file. Press the same button to stop and save it.", 6000);
    else controls.hint("The sound cannot be recorded here.");
  }
  /** Not pressed: the player has gone, or the page is hidden. */
  async function endTape(pressed: boolean) {
    if (!taped) return;
    taped = false;
    ending = true;
    const file = await engine.stopTape().finally(() => (ending = false));
    if (!file) return tell("Nothing was recorded, so there is no file.");
    refused = false;
    if (pressed || savesAlone) return save(file, pressed);
    // Here the browser asks where to put it, so somebody has to be there.
    wait(file);
    remind();
  }
  async function save(file: File, pressed = true) {
    wait(undefined);
    const how = await handOver(file, pressed);
    if (how === "saved") tell(`The sound is saved as ${file.name}, with your downloads.`);
    if (how === "offered") tell("Your browser asks whether to download the file. Say yes to keep it.", 8000);
    if (how !== "closed") return;
    if (refused) return tell("The file was let go.");
    refused = true;
    wait(file);
    controls.hint("Not saved yet. Press the button again to save the file, or to let it go.", 8000);
  }
  function wait(file: File | undefined) {
    unsaved = file;
    controls.unsaved = !!file;
  }
  function remind() {
    if (unsaved && !resting && !document.hidden)
      controls.later("Your sound file is not saved yet. Its button in the menu saves it.", 7000, () => !!unsaved);
  }
  /** Says it now, or when somebody is back to read it. */
  function tell(text: string, ms = 5000) {
    if (resting || document.hidden) news.push(text);
    else controls.hint(text, ms);
  }
  function catchUp() {
    if (resting) return;
    for (const text of news.splice(0)) controls.later(text, 6000);
    remind();
  }
  addEventListener("beforeunload", (e) => {
    if (taped || unsaved) e.preventDefault();
  });

  // ---- Beginning, resting, waking

  engine.onOpen = () => {
    const [x, y] = first;
    wakeUp();
    const hello = engine.touch("hello", "chords", width(), x, Math.max(y, 0.55), false);
    setTimeout(() => hello.end(), 500);
    controls.hint("Right is higher, up is brighter. The light below holds 12 instruments.", 7000);
    const { looper } = engine;
    if (restored)
      controls.later("Your last loop is still here: Undo in the menu brings it back.", 6000, () => !looper.count && !looper.recording && looper.canUndo);
    guided = performance.now() + GUIDE_MS;
    void stayAwake();
  };
  function wakeUp() {
    resting = false;
    touched = performance.now();
    stage.form = 0;
    dock.inert = false;
    document.body.classList.add("started");
    catchUp();
  }
  function asks() {
    // It says why there is no light now.
    if (document.body.classList.contains("broken")) return;
    invite.textContent = air?.on && !away ? "Raise a hand, or touch anywhere to play" : "Touch anywhere to play";
  }
  function rest() {
    resting = true;
    asks();
    controls.open(false);
    stage.form = 1;
    dock.inert = true;
    document.body.classList.remove("started");
    void endTape(false);
  }

  async function stayAwake() {
    try {
      await navigator.wakeLock?.request("screen");
    } catch {
      // Battery saver may refuse: the screen then dims as it always does.
    }
  }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      letGo();
      // The file is closed first: a page that sleeps may never wake up again.
      void endTape(false);
      engine.sleep();
    } else {
      engine.wake();
      catchUp();
      if (engine.running) void stayAwake();
    }
  });

  // ---- Each frame

  let before = performance.now();
  requestAnimationFrame(function frame(now) {
    requestAnimationFrame(frame);
    // Slow frames while the instruments are built say nothing of this screen.
    if (engine.opening || engine.starting) stage.excuse();
    const dt = Math.min(Math.max((now - before) / 1000, 0.001), 1);
    before = now;
    for (const l of engine.heard()) {
      if (l.kind === "down") stage.down(l.key, l.x, l.y, l.inst, l.cols, 0.75);
      else if (l.kind === "move") stage.move(l.key, l.x, l.y);
      else if (l.kind === "up") stage.up(l.key);
      else if (l.kind === "pulse") stage.beat(l.strength);
      else stage.twinkle(l.x, l.y);
    }
    engine.listen(dt);
    // The columns help an open hand to aim.
    const aim = now < guided ? 1 : [...hands.values()].some((h) => !h.closed) ? 0.6 : 0;
    const guide = resting ? 0 : aim * (instrument(controls.inst).role === "drums" ? 2.4 : 1.2);
    stage.guide += (guide - stage.guide) * (1 - Math.exp(-dt * 3));
    // While nobody is there the light may be smooth: finding a hand is less work than following two.
    stage.spare = !air?.on || away ? 0 : watching && !hands.size ? Math.min(air.needs, 1) : air.needs;
    stage.frame(dt, engine.level, engine.bands, engine.opening);
    if (engine.running) controls.frame();
    const { looper } = engine;
    // The time alone begins when the last of these ends.
    if (held.size || looper.recording || looper.count || controls.isOpen) touched = now;
    else if (engine.running && !resting && now - touched > REST_MS) rest();
    if (held.size || controls.isOpen) played = now;
    else if (taped && now - played > TAPE_MS) void endTape(false);
  });

  if (import.meta.env.DEV) Object.assign(window, { lumina: { engine, stage, controls } });
}

let lights: Lights | undefined;
function broken(why: unknown) {
  console.error(why);
  if (document.body.classList.contains("broken")) return;
  document.body.classList.add("broken");
  // It tells its quality once it has drawn something.
  invite.textContent = lights?.quality
    ? "The light stopped. Load the page again."
    : "This browser can't draw Lumina's lights. Try an up-to-date Chrome, Edge or Safari.";
}
Lights.on(canvas, broken)
  .then((l) => run((lights = l)))
  .catch(broken);

// Kept for use without the internet, when it is a page of its own on a secure address.
if (import.meta.env.PROD && isSecureContext && self === top) {
  const { serviceWorker } = navigator;
  // On a first visit the files came before there was anyone to keep them: they are asked for once more.
  if (serviceWorker && !serviceWorker.controller)
    serviceWorker.addEventListener("controllerchange", () => void stock(), { once: true });
  serviceWorker?.register("/sw.js").catch((e) => console.warn("Not kept for offline use:", e));
}
async function stock() {
  if (document.readyState !== "complete") await new Promise((r) => addEventListener("load", r, { once: true }));
  await document.fonts?.ready;
  const named = [...document.querySelectorAll<HTMLElement>("script[src], link[rel=stylesheet]")].map(
    (e) => (e as HTMLScriptElement).src || (e as HTMLLinkElement).href,
  );
  const files = [...named, ...performance.getEntriesByType("resource").map((r) => r.name)].filter((f) =>
    f.startsWith(`${location.origin}/assets/`),
  );
  for (const file of new Set(["/", "/manifest.webmanifest", "/icon-192.png", ...files])) fetch(file).catch(() => {});
}
