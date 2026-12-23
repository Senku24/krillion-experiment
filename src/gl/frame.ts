/** CPU side of the shared `Frame` uniform block (std140: two mat4, then vec4s). */
import type { Mat4 } from './math';

export class FrameData {
  readonly data = new Float32Array(80);
  readonly viewProj: Mat4 = this.data.subarray(0, 16);
  readonly view: Mat4 = this.data.subarray(16, 32);
  readonly cam = this.data.subarray(32, 36);
  readonly res = this.data.subarray(36, 40);
  readonly hero = this.data.subarray(40, 44);
  readonly heroTint = this.data.subarray(44, 48);
  readonly fogNear = this.data.subarray(48, 52);
  readonly fogLow = this.data.subarray(52, 56);
  readonly absorb = this.data.subarray(56, 60);
  readonly key = this.data.subarray(60, 64);
  readonly keyTint = this.data.subarray(64, 68);
  readonly rim = this.data.subarray(68, 72);
  readonly mood = this.data.subarray(72, 76);
  readonly look = this.data.subarray(76, 80);

  resolution(width: number, height: number): void {
    this.res[0] = width; this.res[1] = height; this.res[2] = 1 / width; this.res[3] = 1 / height;
  }
}
