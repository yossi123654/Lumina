import type { Sound } from "../worlds.ts";

/** Where a note's sound goes: straight out, into the room, into the echo. */
export interface Sends {
  dry: AudioNode;
  verb: AudioNode;
  echo: AudioNode;
}

/** What a finger holds on to, whichever way its sound is made. */
export interface Held {
  /** `freqs` when the finger reached another note. */
  move(t: number, y: number, pan: number, freqs?: number[]): void;
  end(t: number): void;
}

/** How loud things are at the bottom of the screen, at the height most people play, and at the top. */
export type Touch = readonly [soft: number, middle: number, hard: number];
export const STRING: Touch = [0.4, 0.848, 1];
export const SKIN: Touch = [0.4, 0.86, 1];
export const SYNTH: Touch = [0.7, 1, 1.08];
const MIDDLE = 0.6;

/** A smooth line through the three: soft playing has the most room. */
export function force([soft, middle, hard]: Touch, y: number) {
  const rise = (middle - soft - MIDDLE ** 2 * (hard - soft)) / (MIDDLE - MIDDLE ** 2);
  return soft + rise * y + (hard - soft - rise) * y * y;
}

/** A little more or less each time, as by hand: `by` is the most, as a share. */
export const vary = (by: number) => 1 + (Math.random() * 2 - 1) * by;

/** A note, or a chord of them, that follows a finger until it lifts. */
export class Voice implements Held {
  private oscs: { osc: OscillatorNode; ratio: number; tone: number }[] = [];
  private mods: { osc: OscillatorNode; depth: GainNode; tone: number }[] = [];
  private filter: BiquadFilterNode;
  private amp: GainNode;
  private pan: StereoPannerNode;
  private sound: Sound;
  /** The latest moment the loudness is already planned for: nothing may be planned before it. */
  private planned: number;
  private peak: number;
  private ended = false;

  constructor(ctx: BaseAudioContext, out: Sends, sound: Sound, freqs: number[], y: number, pan: number, t: number, level = 1) {
    this.sound = sound;
    this.peak = (sound.gain * level) / Math.sqrt(freqs.length);
    this.filter = new BiquadFilterNode(ctx, { type: "lowpass", Q: sound.q ?? 0.7, frequency: this.cutoff(y) });
    this.amp = new GainNode(ctx, { gain: 0 });
    this.pan = new StereoPannerNode(ctx, { pan });

    freqs.forEach((f, tone) => {
      let bend: GainNode | undefined;
      if (sound.fm) {
        const { ratio, index, decay, sustain } = sound.fm;
        const osc = new OscillatorNode(ctx, { frequency: f * ratio });
        bend = new GainNode(ctx, { gain: 0 });
        const depth = index * f * ratio;
        bend.gain.setValueAtTime(depth, t);
        bend.gain.setTargetAtTime(depth * sustain, t, decay / 2);
        osc.connect(bend);
        osc.start(t);
        this.mods.push({ osc, depth: bend, tone });
      }
      for (const o of sound.osc) {
        const ratio = o.ratio ?? 1;
        const osc = new OscillatorNode(ctx, { type: o.type, frequency: f * ratio, detune: o.detune ?? 0 });
        const level = new GainNode(ctx, { gain: o.gain });
        bend?.connect(osc.frequency);
        osc.connect(level).connect(this.filter);
        osc.start(t);
        this.oscs.push({ osc, ratio, tone });
      }
    });

    this.filter.connect(this.amp).connect(this.pan);
    this.pan.connect(out.dry);
    if (sound.verb) this.pan.connect(new GainNode(ctx, { gain: sound.verb })).connect(out.verb);
    if (sound.echo) this.pan.connect(new GainNode(ctx, { gain: sound.echo })).connect(out.echo);

    if (sound.bite) {
      this.filter.frequency.setValueAtTime(Math.min(this.cutoff(y) * sound.bite, 16000), t);
      this.filter.frequency.setTargetAtTime(this.cutoff(y), t + 0.005, sound.decay / 4);
    }
    this.amp.gain.setValueAtTime(0, t);
    this.amp.gain.linearRampToValueAtTime(this.peak, t + sound.attack);
    this.amp.gain.setTargetAtTime(this.peak * sound.sustain, t + sound.attack, sound.decay / 3);
    this.planned = t + sound.attack;
  }

  /** Higher on the screen is brighter. */
  private cutoff(y: number) {
    const [low, high] = this.sound.cut;
    return low * (high / low) ** Math.min(Math.max(y, 0), 1);
  }

  move(t: number, y: number, pan: number, freqs?: number[]) {
    if (this.ended) return;
    this.filter.frequency.setTargetAtTime(this.cutoff(y), t, 0.04);
    this.pan.pan.setTargetAtTime(pan, t, 0.05);
    if (!freqs) return;
    const { glide, sustain, decay, fm } = this.sound;
    for (const o of this.oscs) o.osc.frequency.setTargetAtTime(freqs[o.tone] * o.ratio, t, glide / 2);
    if (fm)
      for (const m of this.mods) {
        const f = freqs[m.tone] * fm.ratio;
        m.osc.frequency.setTargetAtTime(f, t, glide / 2);
        m.depth.gain.setTargetAtTime(f * fm.index * 0.6, t, 0.006);
        m.depth.gain.setTargetAtTime(f * fm.index * fm.sustain, t + 0.03, fm.decay / 2);
      }
    // In a fast slide the strikes would pile up, and sound on after the finger lifts.
    if (this.planned > t + 0.04) return;
    // Struck again, softly, or a slide over short notes would be silent.
    const at = Math.max(t, this.planned);
    this.amp.gain.setTargetAtTime(this.peak * Math.max(0.75, sustain), at, 0.008);
    this.amp.gain.setTargetAtTime(this.peak * sustain, at + 0.04, decay / 3);
    this.planned = at + 0.04;
  }

  end(t: number) {
    if (this.ended) return;
    this.ended = true;
    const { release } = this.sound;
    const at = Math.max(t, this.planned);
    this.amp.gain.setTargetAtTime(0, at, release / 4);
    // By then it is far too faint to hear, and every tail costs work.
    const stop = at + release * 1.5 + 0.05;
    for (const { osc } of this.oscs) osc.stop(stop);
    for (const { osc } of this.mods) osc.stop(stop);
    this.oscs[0].osc.onended = () => this.pan.disconnect();
  }
}
