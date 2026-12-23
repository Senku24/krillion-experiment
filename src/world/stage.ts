/** Owns the canvas: resolution, camera, light, residents and the order everything is drawn in. */
import { FrameData } from '../gl/frame';
import { Device, type Target } from '../gl/gl';
import { clamp, damp, lerp, mat4, project, smooth, type Vec3 } from '../gl/math';
import { Post } from '../gl/post';
import { Backdrop } from './backdrop';
import type { Creature } from './creatures/creature';
import { blossom } from './creatures/blossom';
import { Fields, Hero } from './hero';
import { Snow } from './snow';
import { applyMood, zoneAt } from './zones';

export interface View {
  km: number;
  /** World units per second the water streams past. */
  speed: number;
  /** 0..1, brightness of the world around the hero. */
  light: number;
  /** 0..1 */
  tension: number;
  heroPower: number;
}

export class Stage {
  readonly device: Device;
  readonly view: View = { km: 0, speed: 0, light: 1, tension: 0, heroPower: 1 };
  private frame = new FrameData();
  private post: Post;
  private scene!: Target;
  private backdrop: Backdrop;
  private hero: Hero;
  private snow: Snow;
  private fields: Fields;
  private residents: Record<string, Creature>;
  private proj = mat4.create();
  private pose = mat4.create();
  private eye: Vec3 = [0, 0, 9];
  private heroAt: Vec3 = [0, 0, 0];
  private fallen = 0;
  private rush = 0;
  private time = 0;
  resident: { id: string; fade: number; at: Vec3 } | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.device = new Device(canvas);
    this.fields = new Fields(this.device);
    this.post = new Post(this.device);
    this.backdrop = new Backdrop(this.device);
    this.hero = new Hero(this.device, this.fields);
    this.snow = new Snow(this.device, 6000);
    this.residents = { blossom: blossom(this.device) };
  }

  resize(width: number, height: number): void {
    const { canvas } = this.device;
    if (canvas.width === width && canvas.height === height && this.scene) return;
    canvas.width = width; canvas.height = height;
    this.scene?.dispose();
    this.scene = this.device.target(width, height, { depth: true, samples: 4 });
    this.post.resize(width, height);
    this.frame.resolution(width, height);
  }

  render(dt: number): void {
    const { device, frame, view } = this;
    const { gl } = device;
    this.time += dt;
    this.rush = damp(this.rush, view.speed, 5, dt);
    this.fallen = (this.fallen + this.rush * dt) % 4096;
    const t = this.time, zone = zoneAt(view.km), fast = clamp(this.rush / 26);

    // The sea is a real plane above; it leaves the frame within the first few hundred kilometres.
    const sea = view.km <= 0 ? -1.15 : -1.15 + view.km * 0.16;
    const aspect = frame.res[0]! / frame.res[1]!;
    const fov = (aspect < 0.8 ? 0.98 : 0.8) + fast * 0.14;
    this.eye[0] = Math.sin(t * 0.13) * 0.35;
    this.eye[1] = lerp(0.35, 1.1, smooth(0, 60, view.km)) + Math.sin(t * 0.21) * 0.12 + fast * 0.9;
    this.eye[2] = 9;
    const pitch = lerp(0.055, -0.13, smooth(0, 60, view.km)) - fast * 0.05;
    mat4.view(frame.view, this.eye, Math.sin(t * 0.11) * 0.02, pitch, Math.sin(t * 0.17) * 0.008);
    mat4.perspective(this.proj, fov, aspect, 0.1, 160);
    mat4.multiply(frame.viewProj, this.proj, frame.view);
    frame.cam.set([...this.eye, t]);
    this.heroAt = [Math.sin(t * 0.6) * 0.07, Math.sin(t * 0.83) * 0.1 - fast * 0.4, 0];
    frame.hero.set([...this.heroAt, view.heroPower * (0.92 + 0.08 * Math.sin(t * 1.7))]);
    frame.heroTint.set([1, 0.42, 0.2, 0.55]);
    frame.mood.set([view.tension, fast, 0, zone]);
    frame.look.set([0, 0, aspect, 1 / Math.tan(fov / 2)]);
    const grade = applyMood(frame, zone, view.light, view.tension);
    device.setFrame(frame.data);

    this.scene.bind();
    device.setDepth(true, true);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    this.backdrop.draw(sea, this.fallen, 1 - view.light, smooth(3, 4, zone));
    if (this.resident && this.resident.fade > 0) {
      const r = this.resident;
      mat4.compose(this.pose, r.at, t * 0.05, 0.16 + Math.sin(t * 0.3) * 0.08, Math.sin(t * 0.23) * 0.12, 1.7);
      this.residents[r.id]?.draw({ body: this.pose, time: t, fade: r.fade, drag: fast, mood: 0, field: (id) => this.fields.get(id) });
    }
    this.snow.draw(this.fallen, 1, sea);
    this.hero.draw(this.heroAt, t * 0.45, Math.sin(t * 0.5) * 0.25, 0.34, view.heroPower, t);
    this.scene.resolve();

    const at = project(frame.viewProj, this.heroAt);
    this.post.render(this.scene, { width: gl.drawingBufferWidth, height: gl.drawingBufferHeight }, grade, at.w > 0 ? [at.x * 0.5 + 0.5, at.y * 0.5 + 0.5] : null);
  }
}
