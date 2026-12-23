/** Owns the canvas: resolution, camera, light, residents, the reveal, and the order everything is drawn in. */
import { FrameData } from '../gl/frame';
import { Device, type Target } from '../gl/gl';
import { clamp, damp, ease, lerp, mat4, project, smooth, type Vec3 } from '../gl/math';
import { Post } from '../gl/post';
import type { TierId } from '../game/types';
import { Backdrop } from './backdrop';
import { blossom } from './creatures/blossom';
import type { Creature } from './creatures/creature';
import { longtail } from './creatures/longtail';
import { ring } from './creatures/ring';
import { twins } from './creatures/twins';
import { whale } from './creatures/whale';
import { Eyes } from './eyes';
import { Fields, Hero } from './hero';
import type { LogoId } from './logos';
import { Lines, Scenery } from './scenery';
import { Snow } from './snow';
import { Word } from './word';
import { Governor } from './governor';
import { applyMood, zoneAt } from './zones';

export type ResidentId = 'blossom' | 'whale' | 'twins' | 'ring' | 'longtail';
export type Quality = 'auto' | 'low' | 'high';

/** Points at which a falling answer enters the next tier: Likely, Uncommon, Rare, Strange, Longtail. */
export const THRESHOLDS = [20, 40, 60, 78, 93] as const;
export const TIER_TONES: Record<TierId, readonly [number, number, number]> = {
  miss: [0.35, 0.4, 0.45], obvious: [0.95, 0.72, 0.52], overfit: [0.86, 0.62, 0.2], likely: [0.36, 0.72, 0.8],
  uncommon: [0.36, 0.9, 0.62], rare: [0.62, 0.5, 1], strange: [1, 0.34, 0.46], longtail: [1, 0.78, 0.4],
};
const LINE_TIERS: readonly TierId[] = ['likely', 'uncommon', 'rare', 'strange', 'longtail'];

/** Seconds of falling. Distance grows ten times faster than time, so a better answer falls faster. */
const FALL: Record<TierId, number> = { miss: 1.6, obvious: 2.2, overfit: 4.2, likely: 2.7, uncommon: 3.2, rare: 3.7, strange: 4.2, longtail: 4.8 };
const GATHER = 0.75;
const UNITS_PER_POINT = 0.3;
/** How deep Overfit pretends to go before it floats back. */
const OVERFIT_PEAK = 52;

interface Reveal {
  tier: TierId;
  points: number;
  from: number;
  t: number;
  crossed: number;
  landed: boolean;
  resolve(): void;
}

export interface StageEvents {
  /** The answer broke through threshold `index`. */
  line(index: number): void;
  /** It turned round (Overfit) or went silent before paying out (Longtail). */
  twist(tier: TierId): void;
  land(tier: TierId): void;
}

export interface StageOptions { quality: Quality; reduced: boolean; bright: boolean; avatar: LogoId }

const PHONE = typeof matchMedia === 'function' && matchMedia('(pointer: coarse) and (hover: none)').matches;

export class Stage {
  readonly device: Device;
  options: StageOptions;
  /** Displayed depth. The HUD reads it every frame. */
  km = 0;
  zone = 0;
  tension = 0;
  /** 0..1 of the fastest fall. */
  fast = 0;
  light = 1;
  /** Where the eyes look, in normalised device coordinates. */
  readonly look: [number, number] = [0, -0.4];
  onFrame: ((dt: number) => void) | null = null;
  /** Called once if drawing fails. The game goes on without the picture. */
  onFail: ((error: unknown) => void) | null = null;

  private frame = new FrameData();
  private post: Post;
  private scene: Target | null = null;
  private backdrop: Backdrop;
  private hero: Hero;
  private snow: Snow;
  private fields: Fields;
  private word: Word;
  private lines: Lines | null = null;
  private eyes: Eyes | null = null;
  private scenery: Scenery | null = null;
  private residents: Partial<Record<ResidentId, Creature>> = {};
  private queue: (() => void)[];
  private proj = mat4.create();
  private body = mat4.create();
  private eye: Vec3 = [0, 0, 9];
  private heroAt: Vec3 = [0, 0, 0];
  /** Units fallen; the scenery repeats on it. */
  fallen = 0;
  private speed = 0;
  private rush = 0;
  private time = 0;
  private power = 1;
  private flash = 0;
  private targetKm = 0;
  private targetLight = 1;
  private targetTension = 0;
  private reveal: Reveal | null = null;
  private wordState = { tint: [1, 0.8, 0.6] as number[], fade: 0, stream: 0, shatter: 0, gather: 0, height: 1.45 };
  private lineFade = 0;
  private lineLit = [0, 0, 0, 0, 0];
  private progress = 0;
  private guest: { id: ResidentId; fade: number; target: number; age: number; side: number; close: boolean; mood: number } | null = null;
  private shade = 1;
  private shadeTarget = 0;
  private aimAt = [0.5, 0.42];
  private aimNow = [0.5, 0.42];
  private css = { width: 1, height: 1, ratio: 1 };
  private samples = -1;
  private governor = new Governor();
  private broken = false;
  private raf = 0;
  private last = 0;

  constructor(canvas: HTMLCanvasElement, options: StageOptions, private events: StageEvents) {
    this.options = options;
    const device = (this.device = new Device(canvas));
    this.fields = new Fields(device);
    this.post = new Post(device);
    this.backdrop = new Backdrop(device);
    this.hero = new Hero(device, this.fields);
    this.hero.avatar = options.avatar;
    this.snow = new Snow(device, PHONE || options.quality === 'low' ? 2600 : 6000);
    this.word = new Word(device);
    const resident = (id: ResidentId, make: (d: Device) => Creature) => () => { const c = make(device); c.warm(); this.residents[id] = c; };
    // Built one per frame behind the title, so the first picture is not held up.
    this.queue = [
      () => { this.lines = new Lines(device); },
      () => { this.scenery = new Scenery(device); },
      resident('blossom', blossom),
      () => { this.eyes = new Eyes(device); },
      resident('whale', whale), resident('twins', twins), resident('ring', ring), resident('longtail', longtail),
      () => { this.fields.get('openai'); this.fields.get('gemini'); },
    ];
  }

  /** Finishes building everything now. For tests and the lab. */
  complete(): void {
    while (this.queue.length) this.queue.shift()!();
  }

  // ---- verbs ---------------------------------------------------------------------------------------

  setAvatar(id: LogoId): void {
    this.hero.avatar = id;
  }

  /** Rests at a depth. Moves there smoothly, or at once when `snap`. */
  hover(km: number, snap = false): void {
    this.targetKm = km;
    this.targetLight = 1;
    if (snap) { this.km = km; this.light = 1; }
    if (this.reveal?.landed) return; // the word is still bursting
    this.reveal = null;
    this.wordState.fade = 0;
    this.lineFade = 0;
  }

  /** Where on screen the light should sit: 0..1 from the left and the top. */
  aim(x: number, y: number): void { this.aimAt = [x, y]; }

  setTension(v: number): void { this.targetTension = v; }

  /** Brings a resident in from the dark, or sends the current one away with null. */
  invite(id: ResidentId | null, close = false): void {
    if (!id) { if (this.guest) this.guest.target = 0; return; }
    if (this.guest?.id === id) { this.guest.target = 1; this.guest.close = close; return; }
    this.guest = { id, fade: 0, target: 1, age: 0, side: this.guest ? -this.guest.side : 1, close, mood: 0 };
  }

  /** A sudden dimming, for a rejected answer or a miss. */
  flinch(): void { this.flash = -0.6; }

  /** Plays the fall of an answer from the current depth. Resolves once it has landed. */
  drop(text: string, tier: TierId, points: number, fromKm: number): Promise<void> {
    this.word.set(text, Math.min(6.4, this.halfWidth() * 1.7));
    Object.assign(this.wordState, { tint: [1, 0.82, 0.64], fade: 1, stream: 0, shatter: 0, gather: 0 });
    this.lineLit.fill(0);
    this.progress = 0;
    if (this.guest) this.guest.target = 0;
    this.km = this.targetKm = fromKm;
    return new Promise((resolve) => { this.reveal = { tier, points, from: fromKm, t: 0, crossed: 0, landed: false, resolve }; });
  }

  /** Jumps to the landing. */
  skip(): void {
    const r = this.reveal;
    if (r && !r.landed) r.t = Math.max(r.t, GATHER + this.duration(r) - 0.02);
  }

  /** Screen position (0..1 from the top) of each tier line, for its label; null when out of sight. */
  lineLabels(): ({ y: number; lit: boolean } | null)[] {
    return THRESHOLDS.map((_, i) => {
      if (this.lineFade < 0.05) return null;
      const p = project(this.frame.viewProj, [0, this.lineY(i), 0]);
      const y = 0.5 - p.y * 0.5;
      return y > 0.1 && y < 0.92 ? { y, lit: this.lineLit[i]! > 0.4 } : null;
    });
  }

  // ---- frame ---------------------------------------------------------------------------------------

  start(): void {
    if (this.raf) return;
    this.last = performance.now();
    const loop = (now: number) => {
      this.raf = requestAnimationFrame(loop);
      const dt = (now - this.last) / 1000;
      this.last = now;
      if (this.broken || this.device.gl.isContextLost()) return this.blind(Math.min(dt, 0.05));
      try {
        this.govern(dt);
        this.render(Math.min(dt, 0.05));
        this.queue.shift()?.();
      } catch (error) {
        this.broken = true;
        this.onFail?.(error);
      }
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  configure(patch: Partial<StageOptions>): void {
    const requality = patch.quality !== undefined && patch.quality !== this.options.quality;
    Object.assign(this.options, patch);
    this.hero.avatar = this.options.avatar;
    if (requality) { this.governor.reset(); this.resize(this.css.width, this.css.height, this.css.ratio); }
  }

  resize(width: number, height: number, ratio: number): void {
    this.css = { width, height, ratio };
    const low = this.options.quality === 'low';
    const samples = low ? 0 : PHONE ? 2 : 4;
    const budget = this.options.quality === 'high' ? 3.6e6 : low ? 0.7e6 : PHONE ? 1.35e6 : 2.4e6;
    const fit = Math.min(ratio, low ? 1 : 2, Math.sqrt(budget / (width * height))) * this.governor.scale;
    const w = Math.max(2, Math.round(width * fit)), h = Math.max(2, Math.round(height * fit));
    const { canvas } = this.device;
    if (this.scene && canvas.width === w && canvas.height === h && this.samples === samples) return;
    this.samples = samples;
    canvas.width = w; canvas.height = h;
    this.scene?.dispose();
    this.scene = this.device.target(w, h, { depth: true, samples });
    this.post.resize(w, h);
    this.frame.resolution(w, h);
  }

  private govern(dt: number): void {
    if (this.options.quality !== 'auto' || dt > 0.25 || this.queue.length) return;
    if (this.governor.frame(dt)) this.resize(this.css.width, this.css.height, this.css.ratio);
  }

  private halfWidth(): number {
    return (9 * this.frame.look[2]!) / (this.frame.look[3] || 2);
  }

  private duration(r: Reveal): number {
    return this.options.reduced ? 1.2 : FALL[r.tier];
  }

  private lineY(i: number): number {
    return -THRESHOLDS[i]! * UNITS_PER_POINT + this.progress + 0.2;
  }

  /** 0..1 along the fall: quick to start, long to settle, so the last line is always in doubt. */
  private fallCurve(x: number): number {
    return 0.45 * smooth(0, 1, x) + 0.55 * ease.out(x);
  }

  private stepReveal(dt: number): void {
    const r = this.reveal;
    if (!r) return;
    r.t += dt;
    const w = this.wordState, D = this.duration(r), x = clamp((r.t - GATHER) / D);
    w.gather = this.options.reduced ? 1 : ease.out(clamp(r.t / GATHER));
    if (r.landed) {
      w.shatter = clamp(w.shatter + dt / 1.5);
      if (w.shatter >= 1) { w.fade = 0; this.reveal = null; }
      return;
    }
    this.targetLight = 0.1;
    this.lineFade = damp(this.lineFade, 1, 4, dt);
    const before = this.progress;
    let points: number;
    if (r.tier === 'overfit') {
      // sinks like something good, hangs, then bobs back up
      points = x < 0.52 ? OVERFIT_PEAK * this.fallCurve(x / 0.52) : x < 0.66 ? OVERFIT_PEAK : lerp(OVERFIT_PEAK, r.points, ease.inOut((x - 0.66) / 0.34));
      if (x >= 0.62 && r.crossed < 9) { r.crossed = 9; this.events.twist('overfit'); }
      if (x > 0.6) { this.lineLit = this.lineLit.map((v) => damp(v, 0, 6, dt)); w.tint = w.tint.map((v, i) => damp(v, TIER_TONES.overfit[i]!, 5, dt)); }
    } else points = r.points * this.fallCurve(x);
    this.progress = points * UNITS_PER_POINT;
    this.km = this.targetKm = r.from + points * 10;
    const v = dt > 0 ? (this.progress - before) / dt : 0;
    this.speed = this.options.reduced ? 0 : v * 1.8;
    w.stream = damp(w.stream, clamp(Math.abs(v) / 11), 5, dt);
    while (r.crossed < THRESHOLDS.length && points >= THRESHOLDS[r.crossed]!) {
      const i = r.crossed++;
      this.lineLit[i] = 1;
      w.tint = [...TIER_TONES[LINE_TIERS[i]!]];
      this.flash = 0.35 + 0.12 * i;
      this.events.line(i);
    }
    // the jackpot is withheld: everything stops, and it is quiet
    const jackpot = r.tier === 'longtail', hold = jackpot && !this.options.reduced ? 1 : 0;
    if (x >= 1 && jackpot && r.crossed < 9) { r.crossed = 9; this.events.twist('longtail'); this.targetLight = 0; this.invite('longtail', true); }
    if (hold && x >= 1) { this.lineFade = damp(this.lineFade, 0, 5, dt); if (this.guest) this.guest.mood = clamp((r.t - GATHER - D) / hold); }
    if (x >= 1 && r.t >= GATHER + D + hold) {
      r.landed = true;
      this.speed = 0.5;
      this.flash = r.tier === 'longtail' ? 2.4 : 0.5 + r.points / 90;
      this.targetLight = 1;
      this.km = this.targetKm = r.from + r.points * 10;
      this.events.land(r.tier);
      r.resolve();
    }
  }

  /** The picture is gone; the fall still has to land. */
  private blind(dt: number): void {
    this.stepReveal(dt);
    if (!this.reveal) this.km = this.targetKm;
    this.lineFade = 0;
    this.zone = zoneAt(this.km);
    this.tension = this.targetTension;
    document.documentElement.dataset.zone = String(Math.round(this.zone));
    this.onFrame?.(dt);
  }

  render(dt: number): void {
    if (!this.scene) return;
    const { device, frame, options } = this;
    const { gl } = device;
    this.time += dt;
    const t = this.time;
    this.onFrame?.(dt);
    this.stepReveal(dt);
    if (!this.reveal || this.reveal.landed) {
      // between rounds the depth eases to its target and the water follows
      const old = this.km;
      this.km = Math.abs(this.targetKm - this.km) < 0.5 ? this.targetKm : damp(this.km, this.targetKm, 1.5, dt);
      this.speed = options.reduced ? 0 : 0.45 + Math.min(14, Math.sqrt(Math.abs(this.km - old) / Math.max(dt, 1e-3)) * 0.8);
      this.lineFade = damp(this.lineFade, 0, 3, dt);
    }
    this.zone = damp(this.zone, zoneAt(this.km), this.km < 200 ? 9 : 2.2, dt);
    this.rush = damp(this.rush, this.speed, 6, dt);
    this.fast = clamp(this.rush / 26);
    this.fallen = (this.fallen + this.rush * dt) % 4096;
    this.light = damp(this.light, this.targetLight, 3.2, dt);
    this.tension = damp(this.tension, this.targetTension, 3, dt);
    this.flash = damp(this.flash, 0, 3.4, dt);
    this.shade = damp(this.shade, this.shadeTarget, 1.8, dt);
    this.power = damp(this.power, 1 - 0.45 * this.tension, 2, dt);

    // The sea is a real plane above; it leaves the frame within the first few hundred kilometres.
    const under = smooth(0, 60, this.km);
    const sea = -1.15 + Math.max(0, this.km) * 0.16;
    const aspect = frame.res[0]! / frame.res[1]!;
    const tall = aspect < 0.8;
    const sway = options.reduced ? 0 : 1;
    const fov = (tall ? 1 : 0.8) + this.fast * 0.16 * sway;
    const beat = this.tension > 0.55 ? Math.max(0, Math.sin(t * (3.6 + this.tension * 3.6))) ** 8 * (this.tension - 0.55) * 1.6 : 0;
    const shake = sway * (Math.max(0, this.flash) * 0.012 + this.fast * 0.004);
    this.eye[0] = Math.sin(t * 0.13) * 0.35 * sway;
    this.eye[1] = lerp(tall ? 0.9 : 0.35, 1.1, under) + (Math.sin(t * 0.21) * 0.12 + this.fast * 0.9) * sway;
    this.eye[2] = 9 - beat * 0.12;
    const pitch = lerp(tall ? -0.03 : 0.055, 0.115, under) + (this.fast * 0.03 + Math.sin(t * 47) * shake);
    mat4.view(frame.view, this.eye, Math.sin(t * 0.11) * 0.02 * sway + Math.sin(t * 53) * shake, pitch, Math.sin(t * 0.17) * 0.008 * sway);
    mat4.perspective(this.proj, fov, aspect, 0.1, 160);
    mat4.multiply(frame.viewProj, this.proj, frame.view);
    // slide the picture inside the window, so the light clears whatever the page puts over it
    for (let i = 0; i < 2; i++) this.aimNow[i] = damp(this.aimNow[i]!, this.aimAt[i]!, 3, dt);
    const rest = project(frame.viewProj, [0, 0, 0]);
    const shift = [this.aimNow[0]! * 2 - 1 - rest.x, (1 - this.aimNow[1]! * 2 - rest.y) * under] as const;
    this.proj[8] = -shift[0]; this.proj[9] = -shift[1];
    mat4.multiply(frame.viewProj, this.proj, frame.view);
    frame.cam.set([...this.eye, t]);
    this.heroAt = [Math.sin(t * 0.6) * 0.07, Math.sin(t * 0.83) * 0.1 - this.fast * 0.45 * sway, 0];
    const glow = Math.max(0.12, this.power * (0.92 + 0.08 * Math.sin(t * 1.7)) + this.flash * 0.8 + beat * 0.25);
    frame.hero.set([...this.heroAt, glow]);
    frame.heroTint.set([1, 0.42, 0.2, 0.55]);
    frame.mood.set([this.tension, this.fast, beat, this.zone]);
    frame.look.set([this.look[0], this.look[1], aspect, 1 / Math.tan(fov / 2)]);
    const grade = applyMood(frame, this.zone, this.light, this.tension);
    grade.exposure *= (options.bright ? 1.7 : 1) * (1 + Math.max(0, this.flash) * 0.25);
    grade.shade = this.shade;
    grade.fringe += Math.max(0, this.flash) * 5 * sway + this.fast * 2;
    grade.tear = options.reduced ? 0 : Math.max(0, this.tension - 0.93) * 4;
    device.setFrame(frame.data);

    this.scene.bind();
    device.setDepth(true, true);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    this.backdrop.draw(sea, this.fallen, 1 - this.light, smooth(3, 4, this.zone), shift);
    if (under > 0) this.scenery?.draw(this.zone, this.fallen, options.quality === 'low');
    this.drawGuest(dt, aspect);
    this.eyes?.draw(this.tension * under, t);
    this.snow.draw(this.fallen, 0.4 + 0.6 * this.light, sea);
    if (this.lineFade > 0.01) this.lines?.draw(THRESHOLDS.map((_, i) => this.lineY(i)), this.lineLit, this.lineFade);
    this.hero.draw(this.heroAt, t * 0.45, Math.sin(t * 0.5) * 0.25 + this.fast * 0.5 * Math.sin(t * 3), 0.62, glow, t);
    this.word.draw({ time: t, ...this.wordState });
    this.scene.resolve();

    const at = project(frame.viewProj, this.heroAt);
    this.post.render(this.scene, { width: gl.drawingBufferWidth, height: gl.drawingBufferHeight }, grade, at.w > 0 ? [at.x * 0.5 + 0.5, at.y * 0.5 + 0.5] : null);
  }

  private drawGuest(dt: number, aspect: number): void {
    const g = this.guest;
    if (!g) return;
    g.age += dt;
    g.fade = damp(g.fade, g.target, g.target ? 0.9 : 3, dt);
    if (!g.target && g.fade < 0.01) { this.guest = null; return; }
    const creature = this.residents[g.id];
    if (!creature) return;
    const tall = aspect < 0.8, t = this.time, come = ease.out(clamp(g.age / 7));
    if (g.id === 'longtail' && this.reveal === null) g.mood = damp(g.mood, g.close ? 0.7 : 0.15, 0.5, dt);
    let at: Vec3, yaw = Math.sin(t * 0.13) * 0.3, pitch = 0.1, roll = Math.sin(t * 0.23) * 0.1, size = 1;
    const x = tall ? 0.9 * g.side : 4.3;
    switch (g.id) {
      case 'blossom':
        // tipped towards us, so the knot on the crown reads
        at = g.close ? [0, tall ? 2.5 : 2.2, tall ? -5 : -3] : [x, (tall ? 3.4 : 1.7) + (1 - come) * -2.5, -4];
        pitch = 0.82; roll += -g.side * 0.3; size = g.close ? 2.3 : 2;
        yaw = t * 0.06;
        break;
      case 'whale':
        at = [g.side * (13 - g.age * 0.42 - come * 4), g.close ? 2.4 : tall ? 4.2 : 2.6, g.close ? -8 : -10];
        if (g.close) at[0] = g.side * (6 - come * 6.5) + Math.sin(t * 0.08) * 1.5;
        yaw = g.side > 0 ? 0.28 : Math.PI - 0.28; roll = 0; pitch = Math.sin(t * 0.1) * 0.06; size = g.close ? 1.35 : 1.5;
        break;
      case 'twins':
        at = g.close ? [0, 2.7, -3] : [x, tall ? 3.3 : 1.5, -4 - (1 - come) * 8]; size = g.close ? 1.8 : 1.6;
        break;
      case 'ring':
        at = g.close ? [0, 2.6, -5] : [x * 1.15, tall ? 4 : 1.9, -7 - (1 - come) * 10]; yaw = roll = 0; pitch = 0; size = g.close ? 1.7 : 1.6;
        break;
      case 'longtail':
        at = g.close ? [0, 1.9 - (1 - come) * 0.6, -3.2] : [x, tall ? 3.6 : 1.6, -8 - (1 - come) * 6];
        yaw = -at[0] * 0.07 + Math.sin(t * 0.3) * 0.06; pitch = 0.05; roll = Math.sin(t * 0.19) * 0.09 - 0.05; size = g.close ? 1.7 : 1.5;
        break;
    }
    // the fall leaves everybody behind
    at[1] += (1 - g.target) * (1 - g.fade) * 7;
    mat4.compose(this.body, at, yaw, pitch, roll, size);
    creature.draw({ body: this.body, time: t, fade: g.fade, drag: this.fast, mood: g.mood, field: (id) => this.fields.get(id) });
  }

  dispose(): void {
    this.stop();
    this.scene?.dispose();
    this.post.dispose();
  }
}
