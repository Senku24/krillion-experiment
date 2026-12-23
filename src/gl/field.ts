/** Signed distance fields from vector outlines, made once at start-up on the CPU. */

/** Felzenszwalb's exact squared distance transform, one line at a time. */
function transform(f: Float64Array, n: number, d: Float64Array, v: Int32Array, z: Float64Array): void {
  let k = 0;
  v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    let s: number;
    do {
      const r = v[k]!;
      s = (f[q]! + q * q - f[r]! - r * r) / (2 * q - 2 * r);
    } while (s <= z[k]! && --k > -1);
    k++;
    v[k] = q; z[k] = s; z[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1]! < q) k++;
    const r = v[k]!;
    d[q] = (q - r) * (q - r) + f[r]!;
  }
}

function distances(grid: Float64Array, n: number): void {
  const f = new Float64Array(n), d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
  for (let x = 0; x < n; x++) {
    for (let y = 0; y < n; y++) f[y] = grid[y * n + x]!;
    transform(f, n, d, v, z);
    for (let y = 0; y < n; y++) grid[y * n + x] = d[y]!;
  }
  for (let y = 0; y < n; y++) {
    f.set(grid.subarray(y * n, y * n + n));
    transform(f, n, d, v, z);
    grid.set(d, y * n);
  }
}

export const FIELD_SIZE = 192;

/**
 * Distance to the outline in units where the 24-wide icon spans -1..1, negative inside.
 * The square covers -1.25..1.25 and row 0 is the bottom, as GL wants it.
 */
export function logoField(path: string): Float32Array {
  const n = FIELD_SIZE;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = n;
  const c = canvas.getContext('2d', { willReadFrequently: true })!;
  const scale = n / 30; // 24 units plus a 3 unit margin on each side
  c.setTransform(scale, 0, 0, scale, scale * 3, scale * 3);
  c.fillStyle = '#fff';
  c.fill(new Path2D(path), 'evenodd');
  const pixels = c.getImageData(0, 0, n, n).data;
  const outside = new Float64Array(n * n), inside = new Float64Array(n * n);
  for (let i = 0; i < n * n; i++) {
    const a = pixels[i * 4 + 3]! / 255;
    // partial coverage gives the edge its sub-pixel position
    outside[i] = a === 1 ? 0 : a === 0 ? 1e12 : Math.max(0, 0.5 - a) ** 2;
    inside[i] = a === 0 ? 0 : a === 1 ? 1e12 : Math.max(0, a - 0.5) ** 2;
  }
  distances(outside, n);
  distances(inside, n);
  const field = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x;
    field[(n - 1 - y) * n + x] = ((Math.sqrt(outside[i]!) - Math.sqrt(inside[i]!)) * 2.5) / n;
  }
  return field;
}
