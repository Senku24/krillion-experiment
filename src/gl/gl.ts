/**
 * The smallest WebGL2 layer that can carry the game: programs, grids, targets, one shared uniform block.
 * Everything the player sees is a GLSL function evaluated on the GPU. No meshes or images are downloaded.
 */
import { COMMON } from './chunks';
import { mulberry } from './math';

export type GL = WebGL2RenderingContext;
type UniformValue = number | boolean | Float32Array | readonly number[] | WebGLTexture;
type Setter = (value: UniformValue) => void;

export interface Caps {
  /** Half-float colour targets are renderable, so light can go above 1 and bloom properly. */
  hdr: boolean;
  /** MSAA samples usable with the scene format; 0 when unsupported. */
  samples: number;
  maxPointSize: number;
}

export type Blend = 'none' | 'alpha' | 'add';

const HEADER = `#version 300 es
precision highp float;
precision highp int;
`;

export const FRAME_BINDING = 0;
/** Texture unit that always holds the noise table. */
const NOISE_UNIT = 0;

/** Compile errors name the program and show the offending lines, because every shader here is assembled from parts. */
function compile(gl: GL, type: number, source: string, label: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('WebGL context lost');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (import.meta.env.DEV && !gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) {
    const log = gl.getShaderInfoLog(shader) ?? '';
    const lines = source.split('\n');
    const at = [...log.matchAll(/ERROR: \d+:(\d+)/g)].slice(0, 4).map((m) => Number(m[1]));
    const excerpt = at.map((n) => lines.slice(Math.max(0, n - 3), n + 2).map((l, i) => `${Math.max(1, n - 2) + i}: ${l}`).join('\n')).join('\n---\n');
    throw new Error(`[${label}] ${log}\n${excerpt}`);
  }
  return shader;
}

export class Program {
  readonly handle: WebGLProgram;
  private setters: Record<string, Setter> = {};
  private linked = false;

  constructor(private gl: GL, readonly label: string, vertex: string, fragment: string, defines: Record<string, string | number> = {}) {
    const defs = Object.entries(defines).map(([k, v]) => `#define ${k} ${v}\n`).join('');
    const handle = gl.createProgram();
    if (!handle) throw new Error('WebGL context lost');
    this.handle = handle;
    gl.attachShader(handle, compile(gl, gl.VERTEX_SHADER, HEADER + defs + COMMON + vertex, `${label}.vert`));
    gl.attachShader(handle, compile(gl, gl.FRAGMENT_SHADER, HEADER + defs + COMMON + fragment, `${label}.frag`));
    gl.linkProgram(handle);
  }

  /** Linking is only waited for on first use, so drivers can compile many programs in parallel. */
  private finish(): void {
    const { gl, handle } = this;
    this.linked = true;
    if (!gl.getProgramParameter(handle, gl.LINK_STATUS)) {
      if (gl.isContextLost()) return;
      const logs = (gl.getAttachedShaders(handle) ?? []).map((s) => gl.getShaderInfoLog(s)).join('\n');
      throw new Error(`[${this.label}] ${gl.getProgramInfoLog(handle)}\n${logs}`);
    }
    const block = gl.getUniformBlockIndex(handle, 'Frame');
    if (block !== gl.INVALID_INDEX) gl.uniformBlockBinding(handle, block, FRAME_BINDING);
    const count = gl.getProgramParameter(handle, gl.ACTIVE_UNIFORMS) as number;
    let unit = NOISE_UNIT + 1;
    for (let i = 0; i < count; i++) {
      const info = gl.getActiveUniform(handle, i);
      if (!info) continue;
      const location = gl.getUniformLocation(handle, info.name);
      if (!location) continue; // lives in the Frame block
      const name = info.name.replace(/\[0\]$/, '');
      if (name === 'uNoise') { gl.useProgram(handle); gl.uniform1i(location, NOISE_UNIT); continue; }
      this.setters[name] = this.setter(info.type, location, info.size, info.type === gl.SAMPLER_2D ? unit++ : 0);
    }
  }

  private setter(type: number, at: WebGLUniformLocation, size: number, unit: number): Setter {
    const { gl } = this;
    switch (type) {
      case gl.FLOAT: return size > 1 ? (v) => gl.uniform1fv(at, v as Float32Array) : (v) => gl.uniform1f(at, v as number);
      case gl.FLOAT_VEC2: return (v) => gl.uniform2fv(at, v as Float32Array);
      case gl.FLOAT_VEC3: return (v) => gl.uniform3fv(at, v as Float32Array);
      case gl.FLOAT_VEC4: return (v) => gl.uniform4fv(at, v as Float32Array);
      case gl.FLOAT_MAT3: return (v) => gl.uniformMatrix3fv(at, false, v as Float32Array);
      case gl.FLOAT_MAT4: return (v) => gl.uniformMatrix4fv(at, false, v as Float32Array);
      case gl.INT: case gl.BOOL: return (v) => gl.uniform1i(at, Number(v));
      case gl.SAMPLER_2D: return (v) => {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, v as WebGLTexture);
        gl.uniform1i(at, unit);
      };
      default: throw new Error(`[${this.label}] unsupported uniform type ${type}`);
    }
  }

  use(uniforms?: Record<string, UniformValue>): this {
    if (!this.linked) this.finish();
    this.gl.useProgram(this.handle);
    if (uniforms) for (const name in uniforms) this.setters[name]?.(uniforms[name]!);
    return this;
  }

  /** Links now, so the first frame that needs this program does not hitch. */
  warm(): void {
    if (!this.linked) this.finish();
  }

  dispose(): void {
    this.gl.deleteProgram(this.handle);
  }
}

export interface Target {
  texture: WebGLTexture;
  width: number;
  height: number;
  /** Binds for drawing; resolves happen in `resolve`. */
  bind(): void;
  /** Copies the multisampled buffer into `texture`. A no-op without MSAA. */
  resolve(): void;
  dispose(): void;
}

export class Device {
  readonly gl: GL;
  readonly caps: Caps;
  private frameBuffer: WebGLBuffer;
  private empty: WebGLVertexArrayObject;
  private blend: Blend | null = null;
  private depth: string | null = null;

  constructor(readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', {
      antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: false,
    });
    if (!gl) throw new Error('webgl2-unavailable');
    this.gl = gl;
    this.caps = this.detect();
    this.frameBuffer = gl.createBuffer()!;
    gl.bindBuffer(gl.UNIFORM_BUFFER, this.frameBuffer);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, FRAME_BINDING, this.frameBuffer);
    this.empty = gl.createVertexArray()!;
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.disable(gl.DITHER);
    this.noiseTable();
  }

  /** 256x256 random table for `noise()`. G repeats R one z-slice further, so one bilinear fetch yields two slices. */
  private noiseTable(): void {
    const { gl } = this;
    const n = 256, random = mulberry(20170612), r = new Uint8Array(n * n), rg = new Uint8Array(n * n * 2);
    for (let i = 0; i < r.length; i++) r[i] = random() * 256;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = y * n + x;
      rg[i * 2] = r[i]!;
      rg[i * 2 + 1] = r[((y + 239) & 255) * n + ((x + 37) & 255)]!;
    }
    gl.activeTexture(gl.TEXTURE0 + NOISE_UNIT);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, n, n, 0, gl.RG, gl.UNSIGNED_BYTE, rg);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.activeTexture(gl.TEXTURE0 + NOISE_UNIT + 1); // later uploads must not evict it
  }

  private detect(): Caps {
    const { gl } = this;
    gl.getExtension('EXT_color_buffer_float');
    gl.getExtension('EXT_color_buffer_half_float');
    gl.getExtension('OES_texture_float_linear');
    // Extension strings lie on some phones. A complete framebuffer does not.
    const texture = gl.createTexture()!;
    const fbo = gl.createFramebuffer()!;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, 4, 4, 0, gl.RGBA, gl.HALF_FLOAT, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    const hdr = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fbo);
    gl.deleteTexture(texture);
    const supported = gl.getInternalformatParameter(gl.RENDERBUFFER, hdr ? gl.RGBA16F : gl.RGBA8, gl.SAMPLES) as Int32Array | null;
    const range = gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE) as Float32Array;
    return { hdr, samples: supported && supported.length ? Math.max(...supported) : 0, maxPointSize: range[1] ?? 64 };
  }

  /** Uploads the uniform block every program shares. */
  setFrame(data: Float32Array): void {
    const { gl } = this;
    gl.bindBuffer(gl.UNIFORM_BUFFER, this.frameBuffer);
    gl.bufferData(gl.UNIFORM_BUFFER, data, gl.DYNAMIC_DRAW);
  }

  setBlend(mode: Blend): void {
    if (this.blend === mode) return;
    const { gl } = this;
    this.blend = mode;
    if (mode === 'none') { gl.disable(gl.BLEND); return; }
    gl.enable(gl.BLEND);
    // Premultiplied throughout: alpha 0 adds light, alpha 1 covers.
    if (mode === 'alpha') gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    else gl.blendFunc(gl.ONE, gl.ONE);
  }

  setDepth(test: boolean, write: boolean): void {
    const key = `${test}${write}`;
    if (this.depth === key) return;
    const { gl } = this;
    this.depth = key;
    if (test) gl.enable(gl.DEPTH_TEST); else gl.disable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(write);
  }

  setCull(face: 'none' | 'front' | 'back'): void {
    const { gl } = this;
    if (face === 'none') { gl.disable(gl.CULL_FACE); return; }
    gl.enable(gl.CULL_FACE);
    gl.cullFace(face === 'front' ? gl.FRONT : gl.BACK);
  }

  /** Draws `count` vertices that the vertex shader invents from gl_VertexID. */
  drawBare(mode: number, count: number, instances = 1): void {
    const { gl } = this;
    gl.bindVertexArray(this.empty);
    if (instances === 1) gl.drawArrays(mode, 0, count);
    else gl.drawArraysInstanced(mode, 0, count, instances);
  }

  fullscreen(): void {
    this.drawBare(this.gl.TRIANGLES, 3);
  }

  target(width: number, height: number, options: { depth?: boolean; samples?: number; hdr?: boolean; filter?: 'linear' | 'nearest' } = {}): Target {
    const { gl, caps } = this;
    const hdr = (options.hdr ?? true) && caps.hdr;
    const samples = Math.min(options.samples ?? 0, caps.samples);
    const internal = hdr ? gl.RGBA16F : gl.RGBA8;
    const filter = options.filter === 'nearest' ? gl.NEAREST : gl.LINEAR;

    const texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, internal, width, height);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const plain = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, plain);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);

    const buffers: WebGLRenderbuffer[] = [];
    const renderbuffer = (format: number, attachment: number) => {
      const rb = gl.createRenderbuffer()!;
      gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
      if (samples) gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, width, height);
      else gl.renderbufferStorage(gl.RENDERBUFFER, format, width, height);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, attachment, gl.RENDERBUFFER, rb);
      buffers.push(rb);
    };
    let multi: WebGLFramebuffer | null = null;
    if (samples) {
      multi = gl.createFramebuffer()!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, multi);
      renderbuffer(internal, gl.COLOR_ATTACHMENT0);
    }
    if (options.depth) renderbuffer(gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    return {
      texture, width, height,
      bind: () => {
        gl.bindFramebuffer(gl.FRAMEBUFFER, multi ?? plain);
        gl.viewport(0, 0, width, height);
      },
      resolve: () => {
        if (!multi) return;
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, multi);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, plain);
        gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
        // Tiled GPUs would otherwise write the multisampled buffers back to memory.
        gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, options.depth ? [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT] : [gl.COLOR_ATTACHMENT0]);
      },
      dispose: () => {
        gl.deleteTexture(texture);
        gl.deleteFramebuffer(plain);
        if (multi) gl.deleteFramebuffer(multi);
        for (const rb of buffers) gl.deleteRenderbuffer(rb);
      },
    };
  }

  /** A texture from raw floats or bytes: signed distance fields, point clouds, lookup tables. */
  dataTexture(width: number, height: number, data: Float32Array | Uint8Array, channels: 1 | 4, filter: 'linear' | 'nearest' = 'linear'): WebGLTexture {
    const { gl } = this;
    const float = data instanceof Float32Array;
    const texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    const internal = float ? (channels === 1 ? gl.R16F : gl.RGBA32F) : channels === 1 ? gl.R8 : gl.RGBA8;
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, width, height, 0, channels === 1 ? gl.RED : gl.RGBA, float ? gl.FLOAT : gl.UNSIGNED_BYTE, data);
    const f = filter === 'linear' ? gl.LINEAR : gl.NEAREST;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return texture;
  }

  screen(width: number, height: number): void {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, width, height);
  }
}

/** Indexed unit grids are shared by size: a hundred creatures cost a handful of buffers. */
const grids = new WeakMap<GL, Map<string, { vao: WebGLVertexArrayObject; count: number }>>();

export function grid(gl: GL, nu: number, nv: number): { vao: WebGLVertexArrayObject; count: number } {
  let cache = grids.get(gl);
  if (!cache) grids.set(gl, (cache = new Map()));
  const key = `${nu}x${nv}`;
  const found = cache.get(key);
  if (found) return found;
  const points = new Float32Array((nu + 1) * (nv + 1) * 2);
  let k = 0;
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { points[k++] = i / nu; points[k++] = j / nv; }
  const wide = (nu + 1) * (nv + 1) > 65535;
  const index = wide ? new Uint32Array(nu * nv * 6) : new Uint16Array(nu * nv * 6);
  k = 0;
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
    index[k++] = a; index[k++] = b; index[k++] = c; index[k++] = b; index[k++] = d; index[k++] = c;
  }
  const vao = gl.createVertexArray()!;
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  const made = { vao, count: index.length };
  cache.set(key, made);
  return made;
}

export function drawGrid(gl: GL, g: { vao: WebGLVertexArrayObject; count: number }, nu: number, nv: number, instances = 1): void {
  gl.bindVertexArray(g.vao);
  const type = (nu + 1) * (nv + 1) > 65535 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;
  if (instances === 1) gl.drawElements(gl.TRIANGLES, g.count, type, 0);
  else gl.drawElementsInstanced(gl.TRIANGLES, g.count, type, 0, instances);
}
