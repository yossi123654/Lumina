import { type Gesture, Looper } from "../music/looper.ts";
import { bassRoot, chord, columnAt, columnsFor, DRUMS, hz, notesFor, step } from "../music/scale.ts";
import { Transport } from "../music/transport.ts";
import { type Inst, instrument } from "../instruments.ts";
import { type World, WORLDS } from "../worlds.ts";
import { hit } from "./drums.ts";
import { Played, Sampler } from "./sampler.ts";
import { type Held, type Sends, Voice } from "./voices.ts";

/** Something to see, at the moment its sound is heard. */
export type Light =
  | { time: number; kind: "down"; key: string; x: number; y: number; inst: Inst; cols: number }
  | { time: number; kind: "move"; key: string; x: number; y: number }
  | { time: number; kind: "up"; key: string }
  | { time: number; kind: "pulse"; strength: number }
  | { time: number; kind: "twinkle"; x: number; y: number };

/** Seconds planned ahead, so that a busy screen never makes the music stumble. */
const AHEAD = 0.13;
const MOST_NOTES = 28;

/** A finger as the instruments know it: places on the screen, 0 to 1. */
interface Finger {
  move(t: number, x: number, y: number): void;
  end(t: number): void;
}

/** The reverb and echo of one world. */
interface Room {
  /** For what you play, and for the backing, which can be turned off. */
  yours: Sends;
  band: Sends;
  /** A hall costs work even when silent, so only the current world's is open. */
  enter(): void;
  leave(): void;
}

interface Ghost {
  gesture: Gesture;
  key: string;
  beat: number;
  next: number;
  note: Finger;
}

const panAt = (x: number) => (Math.min(Math.max(x, 0), 1) * 2 - 1) * 0.65;

export class Engine {
  readonly looper = new Looper();
  readonly transport = new Transport(WORLDS[0].bpm);
  world: World = WORLDS[0];
  /** The quiet band behind you. */
  backing = true;
  running = false;
  /** Asked for sound, and the browser is still getting it ready. */
  opening = false;
  readonly bands = new Float32Array(16);
  level = 0;

  private ctx?: AudioContext;
  private master!: GainNode;
  private band!: GainNode;
  private analyser!: AnalyserNode;
  private spectrum!: Uint8Array<ArrayBuffer>;
  private rooms = new Map<string, Room>();
  private done = 0;
  private ghosts: Ghost[] = [];
  private ghostId = 0;
  private lights: Light[] = [];
  private live: Held[] = [];
  private sampler?: Sampler;

  /** Called once, when the browser first lets the sound out. */
  onOpen = () => {};

  /** Builds the sound. The browser lets it out only after a touch: see open. */
  prepare() {
    if (this.ctx) return;
    // Without this an iPhone on silent plays nothing.
    const session = (navigator as { audioSession?: { type: string } }).audioSession;
    if (session) session.type = "playback";
    const ctx = new AudioContext({ latencyHint: "interactive" });
    this.ctx = ctx;
    this.master = new GainNode(ctx, { gain: 0.85 });
    const glue = new DynamicsCompressorNode(ctx, { threshold: -20, knee: 18, ratio: 3, attack: 0.008, release: 0.18 });
    const limit = new DynamicsCompressorNode(ctx, { threshold: -3, knee: 0, ratio: 20, attack: 0.002, release: 0.1 });
    this.analyser = new AnalyserNode(ctx, { fftSize: 1024, smoothingTimeConstant: 0.78 });
    this.spectrum = new Uint8Array(this.analyser.frequencyBinCount);
    this.master.connect(glue).connect(limit).connect(ctx.destination);
    limit.connect(this.analyser);
    this.band = new GainNode(ctx, { gain: 0 });
    this.band.connect(this.master);
    // The rooms take time to build, so all are ready before a finger needs one.
    this.room(this.world).enter();
    WORLDS.forEach((w, i) => setTimeout(() => this.room(w), i * 350));
    setInterval(() => this.tick(), 25);
    ctx.addEventListener("statechange", () => this.begin());
  }

  /**
   * Asks for sound. Browsers differ in which moment of a touch they accept, and one
   * asked too early may never answer: call it at every one of them until onOpen.
   */
  open() {
    this.prepare();
    if (this.ctx!.state === "running") this.begin();
    else {
      this.opening = true;
      this.ctx!.resume().catch(() => {});
      // Some browsers refuse without a word: the light then goes back to full speed.
      setTimeout(() => (this.opening = false), 4000);
    }
  }

  private begin() {
    const ctx = this.ctx!;
    if (this.running || ctx.state !== "running") return;
    this.running = true;
    this.opening = false;
    this.transport.start(ctx.currentTime + 0.25);
    this.done = 0;
    this.band.gain.setTargetAtTime(this.backing ? 1 : 0, ctx.currentTime, 1.2);
    this.onOpen();
    // Building the instruments is heavy work: the first sound comes before it.
    setTimeout(() => (this.sampler = new Sampler()), 300);
  }

  /** A phone call or a closed lid stops the sound: this brings it back. */
  wake() {
    if (this.running && this.ctx && this.ctx.state !== "running") void this.ctx.resume();
  }
  sleep() {
    if (this.ctx?.state === "running") void this.ctx.suspend();
  }

  /** Still at the heavy work of starting up, which slows everything else for a while. */
  get starting() {
    return this.running && (this.sampler?.building ?? true);
  }

  /** Answers once an instrument sounds as it should. Until then the world's own synth plays for it. */
  async ready(inst: Inst) {
    const name = instrument(inst).sound?.sample;
    if (name) await this.sampler?.want(name);
  }

  setBacking(on: boolean) {
    this.backing = on;
    if (this.ctx) this.band.gain.setTargetAtTime(on ? 1 : 0, this.ctx.currentTime, 0.15);
  }

  setWorld(world: World) {
    if (world === this.world) return;
    if (this.ctx) {
      this.room(this.world).leave();
      this.room(world).enter();
    }
    this.world = world;
    // The tempo turns where nothing is planned yet.
    this.transport.setBpm(world.bpm, this.done);
  }

  get time() {
    return this.ctx?.currentTime ?? 0;
  }
  /** What is being heard now, in beats. */
  get beat() {
    return this.transport.beatAt(this.time - this.latency);
  }
  private get latency() {
    return this.ctx ? this.ctx.outputLatency || this.ctx.baseLatency || 0 : 0;
  }

  private room(world: World): Room {
    const known = this.rooms.get(world.id);
    if (known) return known;
    const ctx = this.ctx!;
    const { seconds, dark } = world.room;
    const impulse = ctx.createBuffer(2, Math.round(ctx.sampleRate * seconds), ctx.sampleRate);
    // Notes stay clear because the hall answers a moment after them: first the
    // walls, one by one, then the many echoes that make the tail.
    const wait = Math.round(ctx.sampleRate * (0.01 + seconds * 0.005));
    const swell = ctx.sampleRate * 0.04;
    for (let c = 0; c < 2; c++) {
      const d = impulse.getChannelData(c);
      let soft = 0;
      for (let i = wait; i < d.length; i++) {
        const at = (i - wait) / (d.length - wait);
        // The tail loses its high notes as it dies, as in a real hall.
        const keep = 1 - Math.min(dark + at * 0.35, 0.96);
        soft += keep * (Math.random() * 2 - 1 - soft);
        d[i] = soft * Math.min((i - wait) / swell, 1) * (1 - at) * Math.exp(-5 * at);
      }
      for (let k = 0; k < 9; k++) {
        const i = Math.round(ctx.sampleRate * (0.008 + 0.0075 * (k + Math.random() * 0.8)));
        d[i] += (k % 2 ? -1 : 1) * 0.9 * 0.8 ** k;
      }
    }
    const hall = new ConvolverNode(ctx, { buffer: impulse });
    // Low notes left out of the hall, or it fills with mud.
    const clean = new BiquadFilterNode(ctx, { type: "highpass", frequency: 170, Q: 0.5 });
    clean.connect(hall);
    const beats = (world.echo.beats * 60) / world.bpm;
    const delay = new DelayNode(ctx, { maxDelayTime: 2, delayTime: beats });
    const back = new GainNode(ctx, { gain: world.echo.feedback });
    const tone = new BiquadFilterNode(ctx, { type: "lowpass", frequency: 3200 });
    delay.connect(tone).connect(back).connect(delay);

    const make = (to: AudioNode): Sends => {
      const verb = new GainNode(ctx);
      const echo = new GainNode(ctx);
      verb.connect(clean);
      echo.connect(delay);
      return { dry: to, verb, echo };
    };
    const door = new GainNode(ctx);
    hall.connect(door);
    tone.connect(new GainNode(ctx, { gain: 0.7 })).connect(door);
    let closing = 0;
    const room: Room = {
      yours: make(this.master),
      band: make(this.band),
      enter: () => {
        clearTimeout(closing);
        door.connect(this.master);
      },
      // Notes still sounding ring out first.
      leave: () => {
        closing = window.setTimeout(() => door.disconnect(), (seconds + 4) * 1000);
      },
    };
    this.rooms.set(world.id, room);
    return room;
  }

  private note(inst: Inst, cols: number, x: number, y: number, t: number, level: number): Finger {
    const ctx = this.ctx!;
    const world = this.world;
    const out = this.room(world).yours;
    const { role, sound } = instrument(inst);
    const up = (v: number) => Math.min(Math.max(v, 0), 1);
    let col = columnAt(x, cols);

    if (role === "drums") {
      const kit = DRUMS[inst === "hands" ? "hands" : "drums"];
      const strike = (at: number, v: number, c: number) =>
        hit(ctx, out, world.kit, kit[c % kit.length], up(v), panAt((c + 0.5) / cols), at, level);
      strike(t, y, col);
      return {
        move: (at, h, v) => {
          const c = columnAt(h, cols);
          if (c === col) return;
          col = c;
          strike(at, v, c);
        },
        end: () => {},
      };
    }

    const freqs = (c: number) => notesFor(world, inst, cols, c).map(hz);
    const first = freqs(col);
    const built = sound?.sample && this.sampler?.near(sound.sample, first[0]);
    const voice = built
      ? new Played(ctx, out, sound, this.sampler!, first[0], up(y), panAt(x), t, level)
      : new Voice(ctx, out, world[role], first, up(y), panAt(x), t, level);
    this.live.push(voice);
    if (this.live.length > MOST_NOTES) this.live.shift()!.end(t);
    return {
      move: (at, h, v) => {
        const c = columnAt(h, cols);
        voice.move(at, up(v), panAt(h), c === col ? undefined : freqs(c));
        col = c;
      },
      end: (at) => {
        const i = this.live.indexOf(voice);
        if (i >= 0) this.live.splice(i, 1);
        voice.end(at);
      },
    };
  }

  /** A finger comes down: heard at once, and kept in the loop unless it only shows a sound. */
  touch(key: string, inst: Inst, width: number, x: number, y: number, keep = true) {
    const cols = columnsFor(inst, width);
    const note = this.note(inst, cols, x, y, this.time, 1);
    if (keep) this.looper.begin(key, inst, cols, x, y, this.beat);
    return {
      cols,
      move: (x: number, y: number) => {
        note.move(this.time, x, y);
        this.looper.move(key, x, y, this.beat);
      },
      end: () => {
        note.end(this.time);
        this.looper.end(key, this.beat);
      },
    };
  }

  undo() {
    this.looper.undo();
    this.hush();
  }
  clear() {
    this.looper.clear();
    this.hush();
  }
  /** Lifts the loop's fingers that no longer have a recording. */
  private hush() {
    const kept = new Set(this.looper.layers.flat());
    this.ghosts = this.ghosts.filter((g) => {
      if (kept.has(g.gesture)) return true;
      g.note.end(this.time);
      this.lights.push({ time: this.time, kind: "up", key: g.key });
      return false;
    });
  }

  private tick() {
    if (!this.running || this.ctx!.state !== "running") return;
    const now = this.time;
    const until = this.transport.beatAt(now + AHEAD);
    if (until <= this.done) return;
    // After a long stall, carry on from here rather than play it all at once.
    const nowBeat = this.transport.beatAt(now);
    const from = nowBeat - this.done > 1 ? nowBeat : this.done;
    const at = (beat: number) => Math.max(this.transport.timeAt(beat), now);

    for (let s = Math.max(Math.ceil(from * 4), 0); s / 4 < until; s++) this.accompany(s, at(s / 4));

    for (const { gesture, beat } of this.looper.due(from, until)) {
      const { inst, cols, points } = gesture;
      const key = `loop${this.ghostId++}`;
      const t = at(beat);
      const note = this.note(inst, cols, points[0].x, points[0].y, t, 0.85);
      this.ghosts.push({ gesture, key, beat, next: 1, note });
      this.lights.push({ time: t, kind: "down", key, x: points[0].x, y: points[0].y, inst, cols });
    }
    this.ghosts = this.ghosts.filter((g) => {
      const { points, length } = g.gesture;
      for (; g.next < points.length && g.beat + points[g.next].at < until; g.next++) {
        const p = points[g.next];
        const t = at(g.beat + p.at);
        g.note.move(t, p.x, p.y);
        this.lights.push({ time: t, kind: "move", key: g.key, x: p.x, y: p.y });
      }
      if (g.beat + length >= until) return true;
      const t = at(g.beat + length);
      g.note.end(t);
      this.lights.push({ time: t, kind: "up", key: g.key });
      return false;
    });
    this.done = until;
  }

  /** One sixteenth of the backing. It leaves out what you have looped yourself. */
  private accompany(s: number, t: number) {
    const w = this.world;
    const ctx = this.ctx!;
    const kick = w.beat.kick[s % 16] === "x";
    if (kick) this.lights.push({ time: t, kind: "pulse", strength: s % 16 === 0 ? 1 : 0.7 });
    if (!this.backing) return;
    const out = this.room(w).band;
    const bar = Math.floor(s / 16) % 4;
    const sixteenth = 15 / w.bpm;

    if (!this.looper.has("drums")) {
      const soft = 0.42;
      if (kick) hit(ctx, out, w.kit, "kick", 0.4, 0, t, soft);
      if (w.beat.snare[s % 16] === "x") hit(ctx, out, w.kit, "snare", 0.3, 0.1, t, soft * 0.6);
      if (w.beat.hat[s % 16] === "x") hit(ctx, out, w.kit, "hat", 0.25, -0.3, t, soft * 0.5);
    }
    if (s % 16 === 0 && !this.looper.has("chords")) {
      const pad = new Voice(ctx, out, w.pad, chord(w, w.bars[bar], 53).map(hz), 0.5, 0, t);
      pad.end(t + 15 * sixteenth);
    }
    if ((s % 16 === 0 || s % 16 === 10) && !this.looper.has("bass")) {
      const low = bassRoot(w) + ((step(0, w.mode, w.bars[bar]) + 12) % 12);
      new Voice(ctx, out, w.bass, [hz(low)], 0.25, 0, t, 0.42).end(t + sixteenth * (s % 16 ? 4 : 7));
    }
    if (s % 2 === 0 && Math.random() < 0.11) {
      const x = Math.random();
      const cols = 10;
      const f = notesFor(w, "synth", cols, columnAt(x, cols)).map(hz);
      new Voice(ctx, out, w.melody, f, 0.35, panAt(x), t, 0.22).end(t + sixteenth * 2);
      this.lights.push({ time: t, kind: "twinkle", x, y: 0.45 + Math.random() * 0.45 });
    }
  }

  /** The lights whose sound is being heard by now. */
  heard(): Light[] {
    const now = this.time - this.latency;
    if (!this.lights.some((l) => l.time <= now)) return [];
    const out = this.lights.filter((l) => l.time <= now).sort((a, b) => a.time - b.time);
    this.lights = this.lights.filter((l) => l.time > now);
    return out;
  }

  /** Reads how loud each band of the music is now, for the lights. */
  listen(dt: number) {
    if (!this.ctx) return;
    this.analyser.getByteFrequencyData(this.spectrum);
    const n = this.bands.length;
    let sum = 0;
    for (let i = 0; i < n; i++) {
      // Bands widen upwards, as the ear hears.
      const a = Math.floor(1 + 2 ** ((i / n) * 7.6));
      const b = Math.max(a + 1, Math.floor(1 + 2 ** (((i + 1) / n) * 7.6)));
      let v = 0;
      for (let k = a; k < b; k++) v += this.spectrum[k];
      v = (v / (b - a) / 255) * (0.8 + (0.5 * i) / n);
      this.bands[i] += (v - this.bands[i]) * (1 - Math.exp(-dt * (v > this.bands[i] ? 30 : 7)));
      sum += this.bands[i];
    }
    this.level = sum / n;
  }
}
