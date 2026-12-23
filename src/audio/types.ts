import type { TierId } from '../game/types';

export type Cue =
  | 'type' | 'release' | 'reject' | 'repeat' | 'line' | 'land' | 'overfit' | 'longtail'
  | 'miss' | 'plunge' | 'preview' | 'tick' | 'ui' | 'surface' | 'found';

export type Voice = 'blossom' | 'whale' | 'twins' | 'ring' | 'longtail';

/** What the world looks like right now. The sound follows it. */
export interface Mix {
  /** 0..4, fractional depth in zones: 0 title sea, 1 Small Talk, 2 Corpus, 3 Drift, 4 Weights */
  zone: number;
  /** 0..1 */
  tension: number;
  /** 0..1 speed */
  fall: number;
  /** 0..1 how lit the scene is; reveals go dark */
  light: number;
}

export interface CueOptions {
  tier?: TierId;
  step?: number;
  delay?: number;
}
