import { BEND_SPLIT, BEND_WIDE, FILM, FILM_RUN, FOLDS, SHINE, SHINE_POWER } from "./strengths.ts";

/** A number as the shaders want it: never without its point. */
const real = (n: number) => (Number.isInteger(n) ? n.toFixed(1) : String(n));

// Places are 0 to 1 across the screen. Distances and speeds are in short sides:
// u_scale is the screen's size in them, so that a circle is round on any shape.

/** One triangle over the whole screen; needs no buffers. */
export const screen = `
out vec2 v_uv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  v_uv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

/** Soft drops of colour, or of movement, added to the fluid. */
export const splatV = `
layout(location = 0) in vec3 a_place;
layout(location = 1) in vec3 a_value;
uniform vec2 u_scale;
out vec2 v_local;
out vec3 v_value;
void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  v_local = corner * 2.6;
  v_value = a_value;
  vec2 p = a_place.xy + v_local * a_place.z / u_scale;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;
export const splatF = `
in vec2 v_local;
in vec3 v_value;
out vec4 o;
void main() { o = vec4(v_value * exp(-dot(v_local, v_local)), 0.0); }`;

export const advect = `
in vec2 v_uv;
uniform sampler2D u_velocity;
uniform sampler2D u_source;
uniform vec2 u_scale;
uniform float u_dt;
uniform float u_keep;
uniform float u_most;
out vec4 o;
void main() {
  vec2 from = v_uv - u_dt * texture(u_velocity, v_uv).xy / u_scale;
  vec4 c = texture(u_source, from) * u_keep;
  float m = max(max(abs(c.r), abs(c.g)), abs(c.b));
  o = c * min(1.0, u_most / max(m, 1e-4));
}`;

export const curl = `
in vec2 v_uv;
uniform sampler2D u_velocity;
uniform vec2 u_texel;
out vec4 o;
void main() {
  float l = texture(u_velocity, v_uv - vec2(u_texel.x, 0.0)).y;
  float r = texture(u_velocity, v_uv + vec2(u_texel.x, 0.0)).y;
  float b = texture(u_velocity, v_uv - vec2(0.0, u_texel.y)).x;
  float t = texture(u_velocity, v_uv + vec2(0.0, u_texel.y)).x;
  o = vec4(0.5 * (r - l - t + b), 0.0, 0.0, 1.0);
}`;

/** Keeps the small whirls alive, lets hot light rise, and stirs the whole a little. */
export const force = `
in vec2 v_uv;
uniform sampler2D u_velocity;
uniform sampler2D u_curl;
uniform sampler2D u_dye;
uniform vec2 u_texel;
uniform vec2 u_scale;
uniform float u_dt;
uniform float u_curling;
uniform float u_rise;
uniform float u_swirl;
uniform float u_time;
out vec4 o;
void main() {
  float l = abs(texture(u_curl, v_uv - vec2(u_texel.x, 0.0)).x);
  float r = abs(texture(u_curl, v_uv + vec2(u_texel.x, 0.0)).x);
  float b = abs(texture(u_curl, v_uv - vec2(0.0, u_texel.y)).x);
  float t = abs(texture(u_curl, v_uv + vec2(0.0, u_texel.y)).x);
  float c = texture(u_curl, v_uv).x;
  vec2 f = 0.5 * vec2(t - b, l - r);
  f *= u_curling * c / (length(f) + 1e-4);
  vec3 dye = texture(u_dye, v_uv).rgb;
  f.y += u_rise * min(max(max(dye.r, dye.g), dye.b), 1.5);
  vec2 p = v_uv * u_scale;
  f += 0.03 * vec2(sin(p.y * 5.0 + u_time * 0.31) + sin(p.y * 2.3 - u_time * 0.17),
                   sin(p.x * 4.3 - u_time * 0.23) + sin(p.x * 2.1 + u_time * 0.13));
  vec2 m = (v_uv - 0.5) * u_scale;
  f += u_swirl * 0.09 * vec2(-m.y, m.x) / (dot(m, m) * 6.0 + 0.4);
  o = vec4(texture(u_velocity, v_uv).xy + f * u_dt, 0.0, 1.0);
}`;

export const divergence = `
in vec2 v_uv;
uniform sampler2D u_velocity;
uniform vec2 u_texel;
out vec4 o;
void main() {
  vec2 c = texture(u_velocity, v_uv).xy;
  float l = v_uv.x < u_texel.x ? -c.x : texture(u_velocity, v_uv - vec2(u_texel.x, 0.0)).x;
  float r = v_uv.x > 1.0 - u_texel.x ? -c.x : texture(u_velocity, v_uv + vec2(u_texel.x, 0.0)).x;
  float b = v_uv.y < u_texel.y ? -c.y : texture(u_velocity, v_uv - vec2(0.0, u_texel.y)).y;
  float t = v_uv.y > 1.0 - u_texel.y ? -c.y : texture(u_velocity, v_uv + vec2(0.0, u_texel.y)).y;
  o = vec4(0.5 * (r - l + t - b), 0.0, 0.0, 1.0);
}`;

export const pressure = `
in vec2 v_uv;
uniform sampler2D u_pressure;
uniform sampler2D u_divergence;
uniform vec2 u_texel;
out vec4 o;
void main() {
  float l = texture(u_pressure, v_uv - vec2(u_texel.x, 0.0)).x;
  float r = texture(u_pressure, v_uv + vec2(u_texel.x, 0.0)).x;
  float b = texture(u_pressure, v_uv - vec2(0.0, u_texel.y)).x;
  float t = texture(u_pressure, v_uv + vec2(0.0, u_texel.y)).x;
  o = vec4((l + r + b + t - texture(u_divergence, v_uv).x) * 0.25, 0.0, 0.0, 1.0);
}`;

export const gradient = `
in vec2 v_uv;
uniform sampler2D u_pressure;
uniform sampler2D u_velocity;
uniform vec2 u_texel;
out vec4 o;
void main() {
  float l = texture(u_pressure, v_uv - vec2(u_texel.x, 0.0)).x;
  float r = texture(u_pressure, v_uv + vec2(u_texel.x, 0.0)).x;
  float b = texture(u_pressure, v_uv - vec2(0.0, u_texel.y)).x;
  float t = texture(u_pressure, v_uv + vec2(0.0, u_texel.y)).x;
  o = vec4(texture(u_velocity, v_uv).xy - 0.5 * vec2(r - l, t - b), 0.0, 1.0);
}`;

export const copy = `
in vec2 v_uv;
uniform sampler2D u_source;
uniform float u_keep;
out vec4 o;
void main() { o = texture(u_source, v_uv) * u_keep; }`;

/** Moves the dust: carried by the fluid, drawn to fingers, thrown by waves, or forming the title. */
export const dustMove = `
layout(location = 0) in vec2 a_pos;
layout(location = 1) in vec2 a_vel;
layout(location = 2) in float a_life;
layout(location = 3) in vec2 a_seed;
layout(location = 4) in vec2 a_letter;
uniform sampler2D u_velocity;
uniform vec2 u_scale;
uniform float u_dt;
uniform float u_time;
uniform float u_form;
uniform float u_swirl;
uniform float u_drift;
uniform float u_low;
uniform vec2 u_shift;
uniform vec3 u_touch[12];
uniform int u_touches;
uniform vec4 u_wave[10];
uniform int u_waves;
out vec2 o_pos;
out vec2 o_vel;
out float o_life;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  vec2 pos = a_pos;
  vec2 vel = a_vel;
  float life = a_life;
  float form = a_letter.x < 0.0 ? 0.0 : u_form;

  vec2 m = (pos - 0.5) * u_scale;
  float r = length(m) + 0.08;
  vec2 go = textureLod(u_velocity, pos, 0.0).xy * 1.1;
  go += 0.012 * vec2(sin(u_time * 0.3 + a_seed.y * 40.0), cos(u_time * 0.27 + a_seed.x * 40.0));
  go.y += u_drift * (0.5 + a_seed.x);
  go += u_swirl * vec2(-m.y, m.x) / r * (0.018 + 0.05 * exp(-r * 2.5));
  vel += (go - vel) * (1.0 - exp(-2.6 * u_dt));

  for (int i = 0; i < u_touches; i++) {
    vec2 d = (u_touch[i].xy - pos) * u_scale;
    float s = dot(d, d);
    float g = u_touch[i].z * exp(-s * 10.0) / (sqrt(s) + 0.07);
    vel += u_dt * g * (d + vec2(-d.y, d.x) * (0.8 + a_seed.x * 0.6));
  }
  for (int i = 0; i < u_waves; i++) {
    vec2 d = (pos - u_wave[i].xy) * u_scale;
    float s = length(d);
    float b = (s - u_wave[i].z) / 0.06;
    vel += u_dt * u_wave[i].w * exp(-b * b) * d / (s + 0.01);
  }

  vec2 to = (a_letter + u_shift - pos) * u_scale;
  vec2 hover = 0.006 * vec2(sin(u_time * 1.1 + a_seed.x * 30.0), cos(u_time * 0.9 + a_seed.y * 30.0));
  vel = mix(vel, to * 5.0 + hover, form * (1.0 - exp(-22.0 * u_dt)));
  vel *= min(1.0, 2.4 / (length(vel) + 1e-4));

  pos += vel * u_dt / u_scale;
  life -= u_dt * (0.05 + 0.07 * a_seed.y) * (1.0 - form);
  bool away = any(lessThan(pos, vec2(-0.04))) || any(greaterThan(pos, vec2(1.04)));
  if (life <= 0.0 || (away && form == 0.0)) {
    float t = fract(u_time * 0.137);
    float up = hash(a_seed.yx + t);
    pos = vec2(hash(a_seed + t), mix(up, up * up * 0.45, u_low));
    vel = vec2(0.0);
    life = 1.0;
  }
  o_pos = pos;
  o_vel = vel;
  o_life = life;
}`;
export const nothing = `out vec4 o; void main() { o = vec4(0.0); }`;

export const dustV = `
layout(location = 0) in vec2 a_pos;
layout(location = 1) in vec2 a_vel;
layout(location = 2) in float a_life;
layout(location = 3) in vec2 a_seed;
layout(location = 4) in vec2 a_letter;
uniform sampler2D u_dye;
uniform vec3 u_palette[5];
uniform float u_size;
uniform float u_time;
uniform float u_form;
uniform float u_level;
uniform float u_bright;
out vec3 v_colour;
vec3 colour(float x) {
  float p = clamp(x, 0.0, 1.0) * 4.0;
  int i = min(int(p), 3);
  return mix(u_palette[i], u_palette[i + 1], p - float(i));
}
void main() {
  float form = a_letter.x < 0.0 ? 0.0 : u_form;
  float life = mix(smoothstep(0.0, 0.2, a_life) * (1.0 - smoothstep(0.8, 1.0, a_life)), 1.0, form);
  float big = pow(a_seed.x, 14.0);
  float twinkle = 0.65 + 0.35 * sin(u_time * (0.8 + a_seed.y * 2.6) + a_seed.x * 60.0);
  vec3 lit = textureLod(u_dye, a_pos, 0.0).rgb;
  vec3 own = mix(colour(a_seed.y), vec3(0.8, 0.9, 1.0), 0.25) * (0.035 + 0.75 * big) * (0.75 + u_level) * u_bright;
  vec3 letter = mix(colour(a_pos.x * 1.5 - 0.25), vec3(1.0), 0.06) * 0.8;
  v_colour = (mix(own, letter, form) + lit * (0.35 + big)) * life * twinkle;
  v_colour *= 1.0 + min(length(a_vel) * 2.2, 2.2);
  gl_PointSize = u_size * mix(0.75 + 0.35 * a_seed.y + 2.2 * big, 0.58 + 0.34 * a_seed.y, form);
  gl_Position = vec4(a_pos * 2.0 - 1.0, 0.0, 1.0);
}`;
export const dustF = `
in vec3 v_colour;
out vec4 o;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float d = dot(p, p);
  o = vec4(v_colour * exp(-d * 3.2) * step(d, 1.0), 1.0);
}`;

/** Each world's own dim backdrop. Soft, so it is drawn small. */
export const backdrop = `
in vec2 v_uv;
uniform vec2 u_scale;
uniform float u_time;
uniform float u_level;
uniform float u_pulse;
uniform float u_band[16];
uniform vec3 u_palette[5];
uniform int u_from;
uniform int u_to;
uniform float u_turn;
out vec4 o;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float clouds(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { s += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= 0.5; }
  return s;
}
vec3 space(vec2 p) {
  float t = u_time * 0.02;
  float n = clouds(p * 1.7 + 2.0 * clouds(p * 1.3 + t) - t);
  float m = clouds(p * 2.6 + 7.0 + n * 1.5);
  vec3 c = vec3(0.0009, 0.0008, 0.0035);
  c += vec3(0.10, 0.012, 0.26) * pow(n, 5.0) * 0.62;
  c += vec3(0.004, 0.06, 0.26) * pow(m, 5.5) * 0.9;
  c += vec3(0.36, 0.07, 0.05) * pow(n * m, 3.6) * 0.9;
  return c * (0.85 + u_level * 0.9);
}
vec3 ocean(vec2 p) {
  float deep = v_uv.y;
  vec3 c = mix(vec3(0.0005, 0.004, 0.012), vec3(0.002, 0.042, 0.062), deep * deep);
  float x = p.x + (1.0 - v_uv.y) * 0.45 * (p.x + 0.4);
  float ray = noise(vec2(x * 5.0 + u_time * 0.05, u_time * 0.12)) * noise(vec2(x * 11.0 - u_time * 0.07, u_time * 0.09 + 4.0));
  c += vec3(0.02, 0.20, 0.22) * ray * deep * deep * (0.55 + u_level);
  float sway = clouds(p * 2.2 + vec2(u_time * 0.03, -u_time * 0.02));
  return c * (0.55 + 0.9 * sway);
}
vec3 neon(vec2 p) {
  vec3 c = vec3(0.0025, 0.0015, 0.007);
  float x = v_uv.x * 32.0;
  int i = int(x);
  int k = i < 16 ? 15 - i : i - 16;
  float high = u_band[clamp(k, 0, 15)] * 0.62;
  float bar = 1.0 - smoothstep(0.24, 0.42, abs(fract(x) - 0.5));
  float y = v_uv.y;
  float q = clamp(v_uv.x, 0.0, 1.0) * 4.0;
  int j = min(int(q), 3);
  vec3 tint = mix(u_palette[j], u_palette[j + 1], q - float(j));
  float body = (1.0 - smoothstep(high - 0.02, high + 0.02, y)) * (0.02 + 0.2 * pow(clamp(y / max(high, 0.02), 0.0, 1.0), 4.0));
  c += tint * bar * body;
  c += tint * 0.010 * exp(-y * 3.0) * (0.6 + u_pulse);
  return c;
}
vec3 fire(vec2 p) {
  float t = u_time;
  float n = clouds(vec2(p.x * 2.4 + 0.4 * noise(vec2(p.y * 3.0, t * 0.4)), p.y * 1.7 - t * 0.42));
  float f = clamp(n * 1.5 - v_uv.y * 1.15 + 0.16 + u_band[1] * 0.2, 0.0, 1.0);
  vec3 c = vec3(0.006, 0.0018, 0.0012);
  c += vec3(0.42, 0.045, 0.004) * pow(f, 2.8) * 0.62;
  c += vec3(0.55, 0.22, 0.03) * pow(f, 7.0) * 1.1;
  return c;
}
vec3 world(int w, vec2 p) {
  if (w == 0) return space(p);
  if (w == 1) return ocean(p);
  if (w == 2) return neon(p);
  return fire(p);
}
void main() {
  vec2 p = (v_uv - 0.5) * u_scale;
  vec3 c = world(u_to, p);
  if (u_turn < 1.0) c = mix(world(u_from, p), c, u_turn);
  o = vec4(c, 1.0);
}`;

export const scene = `
in vec2 v_uv;
uniform sampler2D u_backdrop;
uniform sampler2D u_dye;
uniform vec2 u_dyeTexel;
uniform vec2 u_scale;
uniform float u_cols;
uniform float u_guide;
out vec4 o;
void main() {
  vec3 dye = texture(u_dye, v_uv).rgb;
  // Old light sinks into the dark instead of leaving a flat stain.
  float lit = max(max(dye.r, dye.g), dye.b);
  dye *= 0.3 + 0.7 * smoothstep(0.0, 0.13, lit);
  vec3 l = texture(u_dye, v_uv - vec2(u_dyeTexel.x, 0.0)).rgb;
  vec3 r = texture(u_dye, v_uv + vec2(u_dyeTexel.x, 0.0)).rgb;
  vec3 b = texture(u_dye, v_uv - vec2(0.0, u_dyeTexel.y)).rgb;
  vec3 t = texture(u_dye, v_uv + vec2(0.0, u_dyeTexel.y)).rgb;
  // Folds of the fluid catch the light, like silk.
  vec2 slope = vec2(length(r) - length(l), length(t) - length(b));
  float light = clamp(1.0 + dot(slope, vec2(-2.2, 3.4)), 0.55, 1.7);
  // The same fold counts the same at every quality of the light.
  vec2 fold = slope / (480.0 * u_dyeTexel.y * u_scale.y);
  float steep = length(fold);
  // Thin as a soap film: a fold shows a hint of rainbow, flat light keeps its colour.
  vec3 phase = vec3(0.0, 0.33, 0.67);
  vec3 film = cos(6.283 * (steep * ${real(FILM_RUN)} + phase)) - cos(6.283 * phase);
  dye *= 1.0 + ${real(FILM)} * smoothstep(0.02, 0.15, steep) * film;
  // A highlight that runs along the lit side of the folds.
  vec3 normal = normalize(vec3(fold * ${real(FOLDS)}, 1.0));
  float shine = pow(max(dot(normal, vec3(-0.35, 0.6, 0.72)), 0.0), ${real(SHINE_POWER)}) * smoothstep(0.05, 0.5, lit);
  vec3 c = texture(u_backdrop, v_uv).rgb + dye * light + mix(dye, vec3(lit), 0.55) * shine * ${real(SHINE)};
  float edge = abs(fract(v_uv.x * u_cols + 0.5) - 0.5) / u_cols * u_scale.x;
  float line = exp(-edge * edge * 500000.0) * smoothstep(0.0, 0.25, v_uv.y) * (1.0 - smoothstep(0.7, 1.0, v_uv.y));
  c += line * u_guide * (vec3(0.022, 0.024, 0.03) + dye * 0.5);
  o = vec4(c, 1.0);
}`;

/** Halos under fingers, rings of a wave, the beam of a note, and a plucked string. */
export const spriteV = `
layout(location = 0) in vec4 a_box;
layout(location = 1) in vec3 a_colour;
layout(location = 2) in vec3 a_kind;
uniform vec2 u_scale;
out vec2 v_local;
out vec3 v_colour;
flat out vec3 v_kind;
flat out vec2 v_half;
void main() {
  v_local = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  v_colour = a_colour;
  v_kind = a_kind;
  v_half = a_box.zw;
  gl_Position = vec4((a_box.xy + v_local * a_box.zw / u_scale) * 2.0 - 1.0, 0.0, 1.0);
}`;
export const spriteF = `
in vec2 v_local;
in vec3 v_colour;
flat in vec3 v_kind;
flat in vec2 v_half;
out vec4 o;
void main() {
  float d = length(v_local);
  float a;
  if (v_kind.x < 0.5) {
    a = exp(-d * d * 5.0) * 0.5 + exp(-d * d * 60.0) * 1.6;
    a *= 1.0 - smoothstep(0.7, 1.0, d);
  } else if (v_kind.x < 1.5) {
    float w = (d - 0.88) * v_half.x / v_kind.y;
    a = exp(-w * w) + 0.05 * pow(d / 0.88, 6.0) * step(d, 0.88);
  } else if (v_kind.x < 2.5) {
    float y = v_local.y - v_kind.y;
    a = exp(-v_local.x * v_local.x * 7.0) * (1.0 - smoothstep(0.6, 1.0, abs(v_local.x))) * exp(-y * y * 2.2);
  } else {
    // Pulled aside most where it was plucked, and tied at both ends.
    float y = v_local.y * 0.5 + 0.5;
    float pluck = clamp(v_kind.z, 0.06, 0.94);
    float h = y < pluck ? y / pluck : (1.0 - y) / (1.0 - pluck);
    h = mix(h, sin(3.14159 * y), 0.6);
    float w = (v_local.x - v_kind.y * h) * v_half.x / 0.0022;
    a = exp(-w * w) * smoothstep(0.0, 0.12, y) * (1.0 - smoothstep(0.88, 1.0, y));
  }
  o = vec4(v_colour * a, 1.0);
}`;

/** A hand in the air, made of light. Its joints are in metres around its palm, and so are all lengths here. */
export const handV = `
uniform vec2 u_scale;
uniform vec2 u_at;
uniform vec4 u_box;
uniform float u_size;
out vec2 v_p;
void main() {
  v_p = mix(u_box.xy, u_box.zw, vec2(gl_VertexID & 1, gl_VertexID >> 1));
  gl_Position = vec4((u_at + v_p * u_size / u_scale) * 2.0 - 1.0, 0.0, 1.0);
}`;
export const handF = `
in vec2 v_p;
uniform vec2 u_joint[21];
uniform vec3 u_colour;
uniform float u_light;
uniform float u_shut;
out vec4 o;

/** How far a place is from the skin around a bone, and where along the bone it is. */
vec2 bone(vec2 a, vec2 b, float ra, float rb) {
  vec2 q = v_p - a, d = b - a;
  float t = clamp(dot(q, d) / max(dot(d, d), 1e-9), 0.0, 1.0);
  return vec2(length(q - d * t) - mix(ra, rb, t), t);
}
/** Joins two shapes as skin does, without a crease. */
float join(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / k;
  return min(a, b) - h * h * k * 0.25;
}
float line(float d, float w) { return exp(-d * d / (w * w)); }

void main() {
  vec2 wrist = u_joint[0];
  vec2 arm = wrist - u_joint[9];
  arm /= max(length(arm), 1e-4);

  // The palm: from the wrist to every knuckle, its two balls, and the web beside the thumb.
  float palm = bone(wrist, u_joint[5], 0.021, 0.0115).x;
  palm = join(palm, bone(wrist, u_joint[9], 0.021, 0.0115).x, 0.012);
  palm = join(palm, bone(wrist, u_joint[13], 0.022, 0.011).x, 0.012);
  palm = join(palm, bone(wrist, u_joint[17], 0.024, 0.0105).x, 0.012);
  palm = join(palm, bone(u_joint[5], u_joint[9], 0.0105, 0.0105).x, 0.01);
  palm = join(palm, bone(u_joint[13], u_joint[17], 0.0105, 0.01).x, 0.01);
  palm = join(palm, bone(wrist, u_joint[1], 0.021, 0.018).x, 0.014);
  palm = join(palm, bone(u_joint[1], u_joint[2], 0.018, 0.0118).x, 0.014);
  palm = join(palm, bone(mix(u_joint[1], u_joint[2], 0.6), u_joint[5], 0.009, 0.009).x, 0.018);
  palm = join(palm, bone(wrist, wrist + arm * 0.09, 0.0245, 0.0265).x, 0.02);

  float d = palm;
  float folds = 0.0;
  float tips = 0.0;
  // From the little finger to the thumb, which lies over the others in a fist.
  for (int f = 4; f >= 0; f--) {
    int k = 1 + f * 4;
    float r = f == 0 ? 0.0106 : f == 4 ? 0.008 : 0.0093;
    // The thumb's first bone is in the palm.
    vec2 low = f == 0 ? vec2(1.0) : bone(u_joint[k], u_joint[k + 1], r * 1.15, r);
    vec2 mid = bone(u_joint[k + 1], u_joint[k + 2], r * (f == 0 ? 1.12 : 1.0), r * 0.94);
    vec2 top = bone(u_joint[k + 2], u_joint[k + 3], r * 0.94, r * 0.76);
    float finger = min(min(low.x, mid.x), top.x);
    // Near its knuckle a finger grows out of the palm: no edge there.
    float own = top.x < min(low.x, mid.x) ? 1.0 : f == 0 ? smoothstep(0.2, 0.9, mid.y) : mid.x < low.x ? 1.0 : smoothstep(0.5, 1.0, low.y);
    folds = max(folds * (1.0 - (1.0 - smoothstep(-0.002, 0.001, finger)) * own), line(finger, 0.0019) * own);
    d = join(d, finger, 0.008);
    tips += line(length(v_p - u_joint[k + 3]), 0.012);
  }

  // It fades where the arm would begin.
  float fade = u_light * (1.0 - smoothstep(-0.03, 0.04, dot(v_p - wrist, arm)));
  float inside = 1.0 - smoothstep(-0.0012, 0.0012, d);
  // Lit from above, and thin as glass in the middle.
  vec2 away = vec2(dFdx(d), dFdy(d));
  float lit = 0.5 + 0.5 * dot(away / max(length(away), 1e-6), vec2(-0.45, 0.89));
  float rim = line(d + 0.0008, 0.0017) * mix(0.32, 1.0, lit * lit);
  float body = exp(min(d, 0.0) / 0.0075) * inside * mix(0.45, 1.0, lit);
  float halo = exp(-max(d, 0.0) / 0.009) * (1.0 - inside);

  vec3 pale = mix(u_colour, vec3(1.0), 0.6);
  vec3 soft = mix(u_colour, vec3(0.6), 0.16);
  vec3 c = soft * (0.13 * inside + 0.5 * body + 0.16 * halo);
  c += pale * (0.8 * rim + 0.3 * folds * inside * mix(0.5, 1.0, lit) + 0.3 * tips * inside * (1.0 - 0.7 * u_shut));
  // The light it holds: there it plays.
  float heart = length(v_p);
  c += pale * (line(heart, 0.004) * 1.6 + line(heart, 0.02) * mix(0.16, 0.6, u_shut));
  // What is behind shines through, but less through a hand that plays: it would drown in its own light.
  o = vec4(c, inside * mix(0.4, 0.8, u_shut)) * fade;
}`;

export const bright = `
in vec2 v_uv;
uniform sampler2D u_source;
out vec4 o;
void main() {
  vec3 c = min(texture(u_source, v_uv).rgb, vec3(12.0));
  float m = max(max(c.r, c.g), c.b);
  o = vec4(c * smoothstep(0.12, 0.9, m), 1.0);
}`;
export const down = `
in vec2 v_uv;
uniform sampler2D u_source;
uniform vec2 u_texel;
out vec4 o;
void main() {
  vec4 c = texture(u_source, v_uv) * 4.0;
  c += texture(u_source, v_uv + u_texel * vec2(1, 1)) + texture(u_source, v_uv + u_texel * vec2(-1, 1));
  c += texture(u_source, v_uv + u_texel * vec2(1, -1)) + texture(u_source, v_uv + u_texel * vec2(-1, -1));
  o = c / 8.0;
}`;
export const up = `
in vec2 v_uv;
uniform sampler2D u_source;
uniform vec2 u_texel;
uniform float u_keep;
out vec4 o;
void main() {
  vec4 c = vec4(0.0);
  c += (texture(u_source, v_uv + u_texel * vec2(-2, 0)) + texture(u_source, v_uv + u_texel * vec2(2, 0)));
  c += (texture(u_source, v_uv + u_texel * vec2(0, -2)) + texture(u_source, v_uv + u_texel * vec2(0, 2)));
  c += 2.0 * (texture(u_source, v_uv + u_texel) + texture(u_source, v_uv - u_texel));
  c += 2.0 * (texture(u_source, v_uv + u_texel * vec2(1, -1)) + texture(u_source, v_uv + u_texel * vec2(-1, 1)));
  o = c / 12.0 * u_keep;
}`;

export const develop = `
in vec2 v_uv;
uniform sampler2D u_scene;
uniform sampler2D u_glow;
uniform float u_bloom;
uniform float u_time;
uniform vec2 u_scale;
uniform vec4 u_wave[8];
uniform int u_waves;
uniform bool u_split;
out vec4 o;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  // A wave bends what is behind its rim, as water does.
  vec2 bend = vec2(0.0);
  for (int i = 0; i < 8; i++) {
    if (i >= u_waves) break;
    vec2 d = (v_uv - u_wave[i].xy) * u_scale;
    float s = length(d);
    float b = (s - u_wave[i].z) / ${real(BEND_WIDE)};
    bend += u_wave[i].w * b * exp(-b * b) * d / (s + 0.01);
  }
  bend /= u_scale;
  vec3 c = textureLod(u_scene, clamp(v_uv + bend, 0.0, 1.0), 0.0).rgb;
  if (u_split && u_waves > 0) {
    c.r = textureLod(u_scene, clamp(v_uv + bend * ${real(1 - BEND_SPLIT)}, 0.0, 1.0), 0.0).r;
    c.b = textureLod(u_scene, clamp(v_uv + bend * ${real(1 + BEND_SPLIT)}, 0.0, 1.0), 0.0).b;
  }
  c += texture(u_glow, v_uv).rgb * u_bloom;
  vec2 e = v_uv - 0.5;
  c *= 1.0 - dot(e, e) * 0.75;
  // Bright light turns white at its heart, as in a photograph, and never clips.
  float m = max(max(c.r, c.g), c.b);
  c = mix(c, vec3(m), smoothstep(1.2, 6.0, m) * 0.6);
  c = 1.0 - exp(-c * 1.35);
  c = pow(c, vec3(1.0 / 2.2));
  // A grain too fine to see, or dark skies on a big screen show steps.
  c += (hash(v_uv + fract(u_time)) - 0.5) / 200.0;
  o = vec4(c, 1.0);
}`;
