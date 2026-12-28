import type { Drum } from "../music/scale.ts";
import type { Kit } from "../worlds.ts";
import type { Sends } from "./voices.ts";

const noises = new WeakMap<BaseAudioContext, AudioBuffer>();
function noise(ctx: BaseAudioContext): AudioBuffer {
  let b = noises.get(ctx);
  if (!b) {
    b = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    noises.set(ctx, b);
  }
  return b;
}

/** One hit. `y` is how hard, and for the skins a little higher. */
export function hit(ctx: BaseAudioContext, out: Sends, kit: Kit, drum: Drum, y: number, pan: number, t: number, level = 1) {
  const force = (0.65 + 0.35 * y) * level;
  const bend = kit.tune * (0.9 + 0.3 * y);
  const deep = drum === "kick" || drum === "doum";
  const mix = new StereoPannerNode(ctx, { pan: deep ? 0 : pan * 0.7 });
  mix.connect(out.dry);
  mix.connect(new GainNode(ctx, { gain: kit.verb * (deep ? 0.25 : 1) })).connect(out.verb);
  let end = t;
  let last: AudioScheduledSourceNode | undefined;

  const fade = (gain: number, seconds: number, at = t) => {
    const g = new GainNode(ctx, { gain: 0 });
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(gain * force, at + 0.0015);
    g.gain.setTargetAtTime(0, at + 0.0015, seconds / 5);
    g.connect(mix);
    return g;
  };
  const run = (n: AudioScheduledSourceNode, at: number, until: number) => {
    n.start(at);
    n.stop(until);
    if (until >= end) {
      end = until;
      last = n;
    }
  };
  const skin = (from: number, to: number, drop: number, seconds: number, gain: number, type: OscillatorType = "sine") => {
    const o = new OscillatorNode(ctx, { type, frequency: from });
    o.frequency.setValueAtTime(from, t);
    o.frequency.setTargetAtTime(to, t, drop);
    o.connect(fade(gain, seconds));
    run(o, t, t + seconds * 1.6);
  };
  const hiss = (type: BiquadFilterType, freq: number, q: number, seconds: number, gain: number, at = t) => {
    const s = new AudioBufferSourceNode(ctx, { buffer: noise(ctx), loop: true });
    s.connect(new BiquadFilterNode(ctx, { type, frequency: freq, Q: q })).connect(fade(gain, seconds, at));
    s.start(at, Math.random() * 0.9);
    const until = at + seconds * 1.6;
    s.stop(until);
    if (until >= end) {
      end = until;
      last = s;
    }
  };

  const r = kit.ring;
  switch (drum) {
    case "kick":
      skin(170 * bend, 47 * kit.tune, 0.028, 0.42 * r, 0.95);
      hiss("lowpass", 2600, 0.5, 0.02, 0.22);
      break;
    case "tom":
      skin(230 * bend, 105 * bend, 0.05, 0.42 * r, 0.62);
      skin(345 * bend, 160 * bend, 0.04, 0.18 * r, 0.16, "triangle");
      break;
    case "snare":
      skin(260 * bend, 180 * bend, 0.02, 0.14 * r, 0.36, "triangle");
      hiss("bandpass", kit.bright * 0.75, 0.6, 0.24 * r, 0.62);
      break;
    case "clap":
      for (const d of [0, 0.011, 0.023]) hiss("bandpass", kit.bright * 0.32, 1.3, 0.03, 0.8, t + d);
      hiss("bandpass", kit.bright * 0.32, 1.1, 0.22 * r, 0.8, t + 0.032);
      break;
    case "hat":
      hiss("highpass", kit.bright * 1.2, 0.8, (0.05 + 0.2 * y * y) * r, 0.3);
      break;
    case "bell":
      skin(820 * bend, 818 * bend, 0.1, 0.7 * r, 0.16);
      skin(1236 * bend, 1234 * bend, 0.1, 0.45 * r, 0.1);
      skin(2210 * bend, 2205 * bend, 0.1, 0.2 * r, 0.05);
      break;
    // Hand drums: a goblet drum's three strokes, a conga, a tambourine and a shaker.
    case "doum":
      skin(165 * bend, 84 * bend, 0.022, 0.55 * r, 0.82);
      skin(250 * bend, 172 * bend, 0.02, 0.16 * r, 0.16);
      hiss("lowpass", 1100, 0.6, 0.018, 0.3);
      break;
    case "conga":
      skin(335 * bend, 236 * bend, 0.012, 0.4 * r, 0.56);
      skin(610 * bend, 470 * bend, 0.01, 0.1 * r, 0.16);
      hiss("bandpass", 1500, 0.9, 0.018, 0.34);
      break;
    case "slap":
      hiss("bandpass", 2300, 0.8, 0.055, 0.85);
      skin(520 * bend, 372 * bend, 0.008, 0.13 * r, 0.42);
      break;
    case "tek":
      hiss("bandpass", 4300, 1.4, 0.04, 0.75);
      skin(1040 * bend, 860 * bend, 0.006, 0.09 * r, 0.3);
      skin(1690 * bend, 1500 * bend, 0.006, 0.05 * r, 0.12);
      break;
    case "riq":
      for (const [f, gain] of [[5170, 0.07], [6930, 0.06], [8410, 0.05], [10150, 0.035]])
        skin(f * bend, f * bend, 1, (0.2 + 0.25 * y) * r, gain, "triangle");
      hiss("highpass", 7200, 0.7, 0.13 * r, 0.26);
      skin(420 * bend, 340 * bend, 0.01, 0.07, 0.2);
      break;
    case "shaker":
      hiss("bandpass", 6200, 1.1, 0.045, 0.26);
      hiss("bandpass", 7000, 1.1, 0.08, 0.5, t + 0.05);
      break;
  }
  if (last) last.onended = () => mix.disconnect();
}
