import type { Engine } from "./audio/engine.ts";
import { type Inst, INSTRUMENTS, instrument } from "./instruments.ts";
import { LOOP_BEATS } from "./music/looper.ts";
import { type World, WORLDS } from "./worlds.ts";

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

/** An open menu that nobody touches leaves the picture free again. */
const IDLE_MS = 9000;
/** Someone who finds the way with the keyboard, or has the buttons read out, needs longer. */
const TYPED_MS = 60_000;
/** Hands in the air play on while another hand is busy with the menu. */
const BUSY_MS = 3500;

const ICONS: Record<Inst, string> = {
  synth: '<path d="M3 15c3 0 3-7 6-7s3 8 6 8 3-6 6-6" />',
  piano:
    '<rect x="3" y="5" width="18" height="14" rx="1.5" /><path d="M9 12.5V19M15 12.5V19" /><path class="solid" d="M7.4 5h3.2v7.5H7.4zM13.4 5h3.2v7.5h-3.2z" />',
  harp: '<path d="M6 20.5V5.5C6 3.8 8 3 9.6 4c2.6 1.6 5.4 2.6 9.4 1.2C18.6 11.5 14 17.5 6 20.5Z" /><path d="M9 5v13.7M12 6v11M15 6.5v7.7" />',
  guitar:
    '<path d="m13.3 10.7 6.2-6.2M18 3l3 3" /><path d="M13.7 10.3c-1.7-1.5-4.2-1.3-5.2.5-.5 1-1.2 1.3-2.2 1.6-2.9.8-4 4-2.5 6.3.4.6.9 1.1 1.5 1.5 2.3 1.5 5.5.4 6.3-2.5.3-1 .6-1.7 1.6-2.2 1.8-1 2-3.5.5-5.2Z" /><circle cx="9.3" cy="14.7" r="1.3" />',
  violin:
    '<path d="M10 9.5V3M8 4h4" /><path d="M10 9c-2.7 0-4.2 1.1-4.2 2.8 0 1.5 1.2 1.7 1.2 2.9s-2 1.5-2 3.5S6.8 21.5 10 21.5s5-1.3 5-3.3-2-2.3-2-3.5 1.2-1.4 1.2-2.9C14.2 10.1 12.7 9 10 9ZM10 13v5" /><path d="m17.5 20.5 2.5-17" />',
  flute: '<path d="m3.5 18.3 15-15 2.2 2.2-15 15z" /><path d="M9.3 14.7v0M12 12v0M14.7 9.3v0" />',
  choir:
    '<circle cx="12" cy="9" r="3.2" /><path d="M6 20.5c0-4 2.6-5.8 6-5.8s6 1.8 6 5.8M6.2 11.2a2.5 2.5 0 1 1 1.3-4.6M2.5 17.5c0-2 .8-3.2 2.3-3.7M17.8 11.2a2.5 2.5 0 1 0-1.3-4.6M21.5 17.5c0-2-.8-3.2-2.3-3.7" />',
  handpan:
    '<path d="M2.5 13c1-4.5 5-6.5 9.5-6.5s8.5 2 9.5 6.5c-1 3.2-5 4.7-9.5 4.7S3.5 16.2 2.5 13Z" /><ellipse cx="12" cy="9.7" rx="2" ry="1" /><ellipse cx="7" cy="12.5" rx="1.5" ry=".9" /><ellipse cx="17" cy="12.5" rx="1.5" ry=".9" /><ellipse cx="12" cy="14.5" rx="1.7" ry=".9" />',
  chords: '<path d="M4 7h16M4 12h16M4 17h16" />',
  bass: '<path d="M3 12c3-9 6-9 9 0s6 9 9 0" />',
  drums: '<ellipse cx="12" cy="8" rx="8" ry="3.5" /><path d="M4 8v8c0 2 3.6 3.5 8 3.5s8-1.5 8-3.5V8" />',
  hands:
    '<ellipse cx="12" cy="5.5" rx="7" ry="2.5" /><path d="M5 5.5c0 5 4.7 5.5 4.7 9.3 0 2.4-1.5 3.4-2.2 5.7h9c-.7-2.3-2.2-3.3-2.2-5.7 0-3.8 4.7-4.3 4.7-9.3" />',
};
/** Of each instrument's touches on the picture of the loop. */
const MARKS: Record<Inst, string> = {
  synth: "#ffd76a", piano: "#fff3d6", harp: "#ffb36a", guitar: "#ff8f5c", violin: "#ff7a7a", flute: "#8af0d0",
  choir: "#ff9be0", handpan: "#9fd0ff", chords: "#c79bff", bass: "#5fb4ff", drums: "#ffffff", hands: "#d8c0a0",
};

/**
 * A press that also works while other fingers play: browsers make a click only of a
 * lone finger. The click itself stays for the keyboard and screen readers: `act` hears
 * whether it was one of those.
 */
function press(button: HTMLElement, act: (typed: boolean) => void) {
  let finger = -1;
  let last = -1000;
  const off = () => {
    finger = -1;
    delete button.dataset.held;
  };
  button.addEventListener("pointerdown", (e) => {
    if (e.button || finger >= 0) return;
    finger = e.pointerId;
    button.setPointerCapture(e.pointerId);
    button.dataset.held = "";
  });
  button.addEventListener("pointerup", (e) => {
    if (e.pointerId !== finger) return;
    off();
    const r = button.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return;
    last = performance.now();
    // Left in focus it would take the space bar, which records.
    button.blur();
    if (!(button as HTMLButtonElement).disabled) act(false);
  });
  button.addEventListener("lostpointercapture", off);
  button.addEventListener("click", (e) => {
    // One made for a hand in the air is not trusted.
    if (performance.now() - last > 500) act(e.isTrusted);
  });
}

interface Listener {
  world(w: World): void;
  inst(i: Inst): void;
  /** The background music was turned on or off. */
  band(): void;
  /** The loop is another one now. */
  loop(): void;
  /** To save what is heard as a file, where that is possible. */
  tape?(): void;
  /** To play without touching, where that is possible. */
  air?(): void;
}

export class Controls {
  inst: Inst;
  /** A sound file waits to be saved. */
  unsaved = false;
  private engine: Engine;
  private on: Listener;
  private hintTimer = 0;
  /** What to say after that, and whether it is still true then. */
  private next: { text: string; ms: number; still: () => boolean }[] = [];
  private idle = 0;
  private patience = IDLE_MS;
  /** When the menu was last used. */
  private used = -1e9;
  private shown = "";
  private taped = "";

  constructor(engine: Engine, on: Listener, inst: Inst) {
    this.engine = engine;
    this.inst = inst;
    this.on = on;
    for (const w of WORLDS) {
      const b = this.choice("worlds", w.id, `<span class="orb"></span><span class="label">${w.name}</span>`);
      b.style.cssText = `--a:${w.orb[0]};--b:${w.orb[1]}`;
      press(b, () => {
        this.paintWorld(w);
        on.world(w);
        this.open(false);
      });
    }
    for (const { id, name } of INSTRUMENTS) {
      const b = this.choice("insts", id, `<svg viewBox="0 0 24 24">${ICONS[id]}</svg><span>${name}</span>`);
      press(b, () => {
        this.choose(id);
        this.open(false);
      });
    }
    this.mark("insts", this.inst);
    this.paintWorld(engine.world);

    // While it records, the light is the button that stops it: nothing to look for.
    press(el("spark"), (typed) => {
      if (engine.looper.recording) this.record();
      else this.open(!this.isOpen, typed);
    });
    press(el("record"), () => {
      this.record();
      this.open(false);
    });
    press(el("undo"), () => engine.undo());
    press(el("clear"), () => engine.clear());
    const band = () => el("band").setAttribute("aria-pressed", String(engine.backing));
    band();
    press(el("band"), () => {
      engine.setBacking(!engine.backing);
      band();
      on.band();
    });
    if (on.tape)
      press(el("tape"), () => {
        this.open(false);
        on.tape!();
      });
    else el("tape").remove();
    if (on.air)
      press(el("air"), () => {
        this.open(false);
        on.air!();
      });
    else el("air").remove();
    if (document.fullscreenEnabled)
      press(el("full"), () => {
        this.open(false);
        if (document.fullscreenElement) void document.exitFullscreen();
        else document.documentElement.requestFullscreen({ navigationUI: "hide" }).catch(() => {});
      });
    else el("full").remove();
    for (const type of ["pointerdown", "keydown", "focusin"]) el("menu").addEventListener(type, () => this.stay());
  }

  get isOpen() {
    return !el("menu").inert;
  }
  open(on: boolean, typed = false) {
    if (on === this.isOpen) return;
    // Someone on the keyboard is taken back to the light, not left in a menu that is gone.
    const inside = el("menu").contains(document.activeElement);
    el("menu").inert = !on;
    document.body.classList.toggle("menu", on);
    el("spark").setAttribute("aria-expanded", String(on));
    if (!on && inside) el("spark").focus();
    if (on && typed) el("insts").querySelector<HTMLElement>('[aria-pressed="true"]')?.focus();
    this.patience = typed ? TYPED_MS : IDLE_MS;
    this.stay();
  }
  /** Closes the menu, unless someone is busy with it. */
  leave() {
    if (performance.now() - this.used > BUSY_MS) this.open(false);
  }
  private stay() {
    this.used = performance.now();
    clearTimeout(this.idle);
    if (this.isOpen) this.idle = window.setTimeout(() => this.open(false), this.patience);
  }

  choose(id: Inst) {
    this.inst = id;
    this.mark("insts", id);
    this.hint(instrument(id).name, 1600);
    this.on.inst(id);
  }

  record() {
    const { looper } = this.engine;
    if (looper.recording) {
      looper.stop(this.engine.beat);
      this.quiet();
      return;
    }
    if (looper.full) {
      this.hint("The loop is full. Undo or clear it to record more.");
      return;
    }
    const first = !looper.count;
    looper.record();
    if (first) this.hint("Play now. It comes back every four bars. Touch the red light to stop.", 6000);
  }

  /** Shows whether the camera is on. While it went away and is waited for, only the button stays lit. */
  camera(on: boolean, waited = false) {
    document.body.classList.toggle("air", on);
    el("air").setAttribute("aria-pressed", String(on || waited));
  }

  /** The button that a hand in the air is at, with room to spare: it cannot be felt. */
  near(x: number, y: number): HTMLButtonElement | undefined {
    const [px, py] = [x * innerWidth, (1 - y) * innerHeight];
    let least = Math.max(40, innerHeight * 0.05);
    let best: HTMLButtonElement | undefined;
    for (const b of el("dock").querySelectorAll<HTMLButtonElement>(this.isOpen ? "button" : "#spark")) {
      // Only a finger may open the full screen: browsers insist.
      if (b.disabled || (b.id === "full" && !document.fullscreenElement)) continue;
      const r = b.getBoundingClientRect();
      const far = Math.hypot(Math.max(r.left - px, px - r.right, 0), Math.max(r.top - py, py - r.bottom, 0));
      if (far < least) [best, least] = [b, far];
    }
    return best;
  }
  /** Lights up the buttons that hands in the air are at. */
  point(at: ReadonlySet<HTMLElement>) {
    for (const b of el("dock").querySelectorAll<HTMLElement>("[data-near]")) if (!at.has(b)) delete b.dataset.near;
    for (const b of at) b.dataset.near = "";
    if (at.size) this.stay();
  }
  /** Presses one for a hand in the air. */
  press(b: HTMLElement) {
    b.dataset.held = "";
    setTimeout(() => delete b.dataset.held, 180);
    b.click();
  }

  private choice(group: string, id: string, html: string) {
    const b = document.createElement("button");
    b.type = "button";
    b.dataset.id = id;
    b.innerHTML = html;
    el(group).append(b);
    return b;
  }
  private mark(group: string, id: string) {
    for (const b of el(group).querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset.id === id));
  }
  private paintWorld(w: World) {
    this.mark("worlds", w.id);
    el("spark").style.cssText = `--a:${w.orb[0]};--b:${w.orb[1]}`;
  }

  hint(text: string, ms = 5000) {
    clearTimeout(this.hintTimer);
    el("hint").textContent = text;
    el("hint").classList.add("on");
    this.hintTimer = window.setTimeout(() => this.quiet(), ms);
  }
  /** Says it when nothing else is being said, and only if it is still true by then. */
  later(text: string, ms: number, still = () => true) {
    if (!this.next.some((n) => n.text === text)) this.next.push({ text, ms, still });
    if (!el("hint").classList.contains("on")) this.quiet();
  }
  /** Takes the hint away. The next one waits until it has faded. */
  private quiet() {
    clearTimeout(this.hintTimer);
    el("hint").classList.remove("on");
    this.hintTimer = window.setTimeout(() => {
      let next = this.next.shift();
      while (next && !next.still()) next = this.next.shift();
      if (next) this.hint(next.text, next.ms);
    }, 700);
  }

  /** Shows whether the sound is going to a file, or one waits to be saved. */
  private tape() {
    const { taping } = this.engine;
    const now = `${taping} ${this.unsaved}`;
    const button = document.getElementById("tape");
    if (now === this.taped || !button) return;
    this.taped = now;
    document.body.classList.toggle("taping", taping);
    button.setAttribute("aria-pressed", String(taping));
    button.title = taping ? "Stop and save the file" : this.unsaved ? "Save the file" : "Record to a file";
    button.setAttribute("aria-label", button.title);
  }

  /** Each frame: the playhead, and the marks and buttons when the loop changed. */
  frame() {
    this.tape();
    const { looper, beat } = this.engine;
    if (looper.recording && looper.full) {
      looper.stop(beat);
      this.hint("The loop is full. Undo or clear it to record more.");
    }
    const on = looper.recording || looper.count > 0;
    if (on) {
      const at = (((beat / LOOP_BEATS) % 1) + 1) % 1;
      el("spark").style.setProperty("--at", at.toFixed(3));
      if (this.isOpen) el("head").style.transform = `translateX(${at * 100}%)`;
    }
    const now = `${looper.recording} ${looper.count} ${looper.layers.length} ${looper.canUndo}`;
    if (now === this.shown) return;
    this.shown = now;
    el("song").classList.toggle("on", on);
    document.body.classList.toggle("looping", on);
    document.body.classList.toggle("recording", looper.recording);
    el("spark").setAttribute("aria-label", looper.recording ? "Stop recording" : "Instruments and worlds");
    el("record").setAttribute("aria-pressed", String(looper.recording));
    el("record").querySelector(".label")!.textContent = looper.recording ? "Stop" : "Record";
    el("record").setAttribute("aria-label", looper.recording ? "Stop recording" : "Record a loop");
    el<HTMLButtonElement>("undo").disabled = !looper.canUndo;
    el<HTMLButtonElement>("clear").disabled = !looper.count;
    el("marks").replaceChildren(
      ...looper.layers.flat().map((g) => {
        const i = document.createElement("i");
        const x = g.start / LOOP_BEATS;
        i.style.cssText = `--x:${x};--w:${Math.min(g.length / LOOP_BEATS, 1 - x)};--y:${g.points[0].x};--c:${MARKS[g.inst]}`;
        return i;
      }),
    );
    if (looper.count && !looper.recording) this.on.loop();
  }
}
