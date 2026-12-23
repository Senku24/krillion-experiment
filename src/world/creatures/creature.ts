import type { Mat4 } from '../../gl/math';
import type { LogoId } from '../logos';

export interface Pose {
  body: Mat4;
  time: number;
  /** 0 gone, 1 fully here. */
  fade: number;
  /** 0..1, how hard the water streams upwards past it. */
  drag: number;
  /** 0..1, how interested it is in the hero. */
  mood: number;
  field(id: LogoId): WebGLTexture;
}

/** A resident of the deep. Drawing order inside `draw` is back to front. */
export interface Creature {
  /** Rough size in its own units, used for framing. */
  radius: number;
  draw(pose: Pose): void;
  warm(): void;
}
