import "./style.css";
import { Air, type Trouble } from "./air/air.ts";
import type { Seen } from "./air/watcher.ts";
import { Engine } from "./audio/engine.ts";
import { type Inst, INSTRUMENTS, instrument } from "./instruments.ts";
import { Lights } from "./light/lights.ts";
import { columnsFor, DRUMS } from "./music/scale.ts";
import { Controls } from "./ui.ts";

/** Left alone this long with no loop playing, the screen goes back to its title. */
const REST_MS = 90_000;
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
const KEYS = ["KeyA", "KeyS", "KeyD", "KeyF", "KeyG", "KeyH", "KeyJ", "KeyK", "KeyL", "Semicolon"];
/** Choose an instrument, in the menu's order. */
const DIGITS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0", "-", "="];

const canvas = document.getElementById("stage") as HTMLCanvasElement;
const dock = document.getElementById("dock")!;
const invite = document.getElementById("invite")!;

function run(stage: Lights) {
  const engine = new Engine();
  const controls = new Controls(engine, {
    world(w) {
      engine.setWorld(w);
      stage.setWorld(w.id);
    },
    inst: (i) => void show(i),
    air: Air.possible ? () => void playInAir() : undefined,
  });
  const air = Air.possible
    ? new Air(follow, (why) => {
        cameraOff();
        controls.hint(TROUBLES[why], 8000);
      })
    : undefined;
  const held = new Map<string, ReturnType<Engine["touch"]> | null>();
  let touched = performance.now();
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
      if (!engine.running) engine.open();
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
    if (e.code === "Escape") controls.open(false);
    else if (digit >= 0) controls.choose(INSTRUMENTS[digit].id);
    else if (i >= 0) {
      controls.open(false);
      down(e.code, 0.14 + (0.72 * i) / (KEYS.length - 1), 0.62);
    } else if (e.code === "Space" && !onButton) {
      e.preventDefault();
      controls.record();
    }
  });
  addEventListener("keyup", (e) => up(e.code));
  addEventListener("blur", letGo);

  // ---- Hands in the air

  const hands = new Map<string, { closed: boolean; over?: HTMLButtonElement }>();
  /** The camera is on, and the hands can be seen. */
  let watching = false;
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
        if (!met) controls.hint("No hand in sight yet. Is the camera open, and is there enough light?", 9000);
      }, 13_000);
    } catch (why) {
      cameraOff();
      controls.hint(TROUBLES[why as Trouble], 8000);
    }
  }
  function cameraOff() {
    watching = false;
    clearTimeout(patience);
    controls.camera(false);
    measure();
    if (resting) asks();
  }

  /** A hand that closes touches the screen where it is, or presses the button there. */
  function follow(seen: readonly Seen[]) {
    for (const key of hands.keys()) {
      if (seen.some((s) => s.key === key)) continue;
      up(key);
      hands.delete(key);
    }
    const pressed: HTMLButtonElement[] = [];
    for (const { key, x, y, on, joints } of seen) {
      const h = hands.get(key) ?? { closed: on };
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

  // ---- Beginning, resting, waking

  engine.onOpen = () => {
    const [x, y] = first;
    wakeUp();
    const hello = engine.touch("hello", "chords", width(), x, Math.max(y, 0.55), false);
    setTimeout(() => hello.end(), 500);
    controls.hint("Right is higher, up is brighter. The light below holds 12 instruments.", 7000);
    guided = performance.now() + GUIDE_MS;
    void stayAwake();
  };
  function wakeUp() {
    resting = false;
    touched = performance.now();
    stage.form = 0;
    dock.inert = false;
    document.body.classList.add("started");
  }
  function asks() {
    invite.textContent = air?.on ? "Raise a hand, or touch anywhere to play" : "Touch anywhere to play";
  }
  function rest() {
    resting = true;
    asks();
    controls.open(false);
    stage.form = 1;
    dock.inert = true;
    document.body.classList.remove("started");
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
      engine.sleep();
    } else {
      engine.wake();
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
    stage.spare = !air?.on ? 0 : watching && !hands.size ? Math.min(air.needs, 1) : air.needs;
    stage.frame(dt, engine.level, engine.bands, engine.opening);
    if (engine.running) controls.frame();
    const { looper } = engine;
    if (engine.running && !resting && !held.size && !looper.recording && !looper.count && now - touched > REST_MS)
      rest();
  });

  if (import.meta.env.DEV) Object.assign(window, { lumina: { engine, stage, controls } });
}

function broken(why: unknown) {
  console.error(why);
  document.body.classList.add("broken");
  invite.textContent = "This browser can't draw Lumina's lights. Try an up-to-date Chrome, Edge or Safari.";
}
Lights.on(canvas, broken).then(run).catch(broken);

// Kept for use without the internet, when it is a page of its own on a secure address.
if (import.meta.env.PROD && isSecureContext && self === top)
  navigator.serviceWorker?.register("/sw.js").catch((e) => console.warn("Not kept for offline use:", e));
