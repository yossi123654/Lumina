export type GL = WebGL2RenderingContext;

export interface Target {
  tex: WebGLTexture;
  fbo: WebGLFramebuffer;
  w: number;
  h: number;
}

/** Two targets that trade places: read one, write the other. */
export interface Swap {
  read: Target;
  write: Target;
  swap(): void;
}

export interface Program {
  use(): void;
  /** Where a uniform lives; null, which GL ignores, when the shader does not use it. */
  u(name: string): WebGLUniformLocation | null;
  /** Throws if it could not be built. Waits until it is. */
  check(): void;
}

/**
 * Only starts to build it. Asking how it went makes the browser wait, so all are
 * started before the first is checked, and it can build them side by side.
 */
export function program(gl: GL, vertex: string, fragment: string, feedback?: string[]): Program {
  const p = gl.createProgram();
  const shaders = ([[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const).map(([type, source]) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, `#version 300 es\nprecision highp float;\nprecision highp sampler2D;\n${source}`);
    gl.compileShader(s);
    gl.attachShader(p, s);
    return { s, source };
  });
  if (feedback) gl.transformFeedbackVaryings(p, feedback, gl.INTERLEAVED_ATTRIBS);
  gl.linkProgram(p);
  const where = new Map<string, WebGLUniformLocation | null>();
  return {
    use: () => gl.useProgram(p),
    u(name) {
      let l = where.get(name);
      if (l === undefined) where.set(name, (l = gl.getUniformLocation(p, name)));
      return l;
    },
    check() {
      if (gl.getProgramParameter(p, gl.LINK_STATUS) || gl.isContextLost()) return;
      for (const { s, source } of shaders)
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS))
          throw new Error(`Shader: ${gl.getShaderInfoLog(s)}\n${source}`);
      throw new Error(`Shader link: ${gl.getProgramInfoLog(p)}`);
    },
  };
}

export function target(gl: GL, w: number, h: number, internal: number, format: number): Target {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  for (const [k, v] of [
    [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
    [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
    [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
    [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
  ])
    gl.texParameteri(gl.TEXTURE_2D, k, v);
  gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, gl.HALF_FLOAT, null);
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.viewport(0, 0, w, h);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  return { tex, fbo, w, h };
}

export function free(gl: GL, ...targets: Target[]) {
  for (const t of targets) {
    gl.deleteTexture(t.tex);
    gl.deleteFramebuffer(t.fbo);
  }
}

export function swap(gl: GL, w: number, h: number, internal: number, format: number): Swap {
  return {
    read: target(gl, w, h, internal, format),
    write: target(gl, w, h, internal, format),
    swap() {
      [this.read, this.write] = [this.write, this.read];
    },
  };
}
