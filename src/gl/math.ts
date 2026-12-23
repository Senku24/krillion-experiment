/** Column-major 4x4 matrices and the few scalar helpers the game leans on. */
export type Vec3 = [number, number, number];
export type Mat4 = Float32Array;

export const TAU = Math.PI * 2;
export const clamp = (x: number, lo = 0, hi = 1): number => (x < lo ? lo : x > hi ? hi : x);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const invLerp = (a: number, b: number, x: number): number => clamp((x - a) / (b - a));
export const smooth = (a: number, b: number, x: number): number => {
  const t = invLerp(a, b, x);
  return t * t * (3 - 2 * t);
};

/** Frame-rate independent approach: `rate` is how many e-folds happen per second. */
export const damp = (from: number, to: number, rate: number, dt: number): number => to + (from - to) * Math.exp(-rate * dt);

/** Critically damped spring. `omega` is roughly 2 / settle-time. Mutates and returns `s`. */
export interface Spring { x: number; v: number }
export function spring(s: Spring, target: number, omega: number, dt: number): Spring {
  const d = s.x - target;
  const k = Math.exp(-omega * dt);
  const c = s.v + omega * d;
  s.x = target + (d + c * dt) * k;
  s.v = (s.v - omega * c * dt) * k;
  return s;
}

export const ease = {
  inOut: (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  out: (t: number): number => 1 - (1 - t) ** 3,
  outExpo: (t: number): number => (t >= 1 ? 1 : 1 - 2 ** (-10 * t)),
  in: (t: number): number => t * t * t,
};

/** Small, fast, seedable. The same day gives the same dive everywhere. */
export function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const mat4 = {
  create: (): Mat4 => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]),

  perspective(out: Mat4, fovY: number, aspect: number, near: number, far: number): Mat4 {
    const f = 1 / Math.tan(fovY / 2);
    out.fill(0);
    out[0] = f / aspect; out[5] = f; out[10] = (far + near) / (near - far); out[11] = -1; out[14] = (2 * far * near) / (near - far);
    return out;
  },

  /** View matrix from a position and yaw / pitch / roll. */
  view(out: Mat4, p: Vec3, yaw: number, pitch: number, roll: number): Mat4 {
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
    // camera axes in world space
    const rx = cy * cr - sy * sp * sr, ry = cp * sr, rz = -sy * cr - cy * sp * sr;
    const ux = -cy * sr - sy * sp * cr, uy = cp * cr, uz = sy * sr - cy * sp * cr;
    const bx = sy * cp, by = sp, bz = cy * cp;
    out[0] = rx; out[4] = ry; out[8] = rz; out[12] = -(rx * p[0] + ry * p[1] + rz * p[2]);
    out[1] = ux; out[5] = uy; out[9] = uz; out[13] = -(ux * p[0] + uy * p[1] + uz * p[2]);
    out[2] = bx; out[6] = by; out[10] = bz; out[14] = -(bx * p[0] + by * p[1] + bz * p[2]);
    out[3] = 0; out[7] = 0; out[11] = 0; out[15] = 1;
    return out;
  },

  multiply(out: Mat4, a: Mat4, b: Mat4): Mat4 {
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
      out[c * 4 + r] = a[r]! * b[c * 4]! + a[4 + r]! * b[c * 4 + 1]! + a[8 + r]! * b[c * 4 + 2]! + a[12 + r]! * b[c * 4 + 3]!;
    }
    return out;
  },

  /** Translate * rotateY * rotateX * rotateZ * scale. */
  compose(out: Mat4, p: Vec3, yaw: number, pitch: number, roll: number, s: number): Mat4 {
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
    out[0] = (cy * cr + sy * sp * sr) * s; out[1] = cp * sr * s; out[2] = (-sy * cr + cy * sp * sr) * s; out[3] = 0;
    out[4] = (-cy * sr + sy * sp * cr) * s; out[5] = cp * cr * s; out[6] = (sy * sr + cy * sp * cr) * s; out[7] = 0;
    out[8] = sy * cp * s; out[9] = -sp * s; out[10] = cy * cp * s; out[11] = 0;
    out[12] = p[0]; out[13] = p[1]; out[14] = p[2]; out[15] = 1;
    return out;
  },
};

/** World point to normalised device coordinates; w <= 0 means behind the camera. */
export function project(viewProj: Mat4, p: Vec3): { x: number; y: number; w: number } {
  const w = viewProj[3]! * p[0] + viewProj[7]! * p[1] + viewProj[11]! * p[2] + viewProj[15]!;
  const x = viewProj[0]! * p[0] + viewProj[4]! * p[1] + viewProj[8]! * p[2] + viewProj[12]!;
  const y = viewProj[1]! * p[0] + viewProj[5]! * p[1] + viewProj[9]! * p[2] + viewProj[13]!;
  return { x: x / w, y: y / w, w };
}
