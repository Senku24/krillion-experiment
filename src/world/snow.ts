/** Fine dust in a box that wraps around the camera. It is what makes speed and light visible. */
import type { Device } from '../gl/gl';
import { motes, type Drawable } from '../gl/kit';
import { mat4 } from '../gl/math';

export class Snow {
  private dust: Drawable;
  private body = mat4.create();

  constructor(device: Device, count: number) {
    this.dust = motes(device, {
      name: 'snow', count, world: true,
      place: /* glsl */ `
vec3 place(float id, out vec4 tint, out float size) {
  vec3 h = hash3(id * 3. + 11.);
  float inner = step(.75, hash(id + 5000.));
  vec3 box = mix(vec3(44., 32., 40.), vec3(14., 16., 14.), inner);
  vec3 p = h * box;
  p.y += uA.x + T * (.05 + .1 * h.z);
  p.x += sin(T * .21 + id) * .35;
  p.z += cos(T * .17 + id * 1.3) * .35;
  p = mod(p - uCam.xyz + box * .5, box) - box * .5 + uCam.xyz;
  vec3 edge = abs(p - uCam.xyz) / (box * .5);
  float rare = pow(hash(id + 900.), 7.);
  size = .007 + .02 * rare;
  // lit by the zone, and by the hero as it passes
  vec3 d = uHero.xyz - p;
  float near = uHero.w / (1. + dot(d, d) * .35);
  vec3 light = uKeyTint.rgb * uKey.w * (.09 + .3 * rare) + uFogNear.rgb * 2. + uHeroTint.rgb * near * 1.5;
  tint = vec4(light * smoothstep(1., .75, max(edge.x, max(edge.y, edge.z))) * uA.y, .35);
  if (p.y > uA.z) tint.rgb *= 0.; // nothing hangs above the sea
  return p;
}`,
    });
  }

  draw(fallen: number, gain: number, seaLevel: number): void {
    this.dust.draw({ body: this.body, a: [fallen, gain, seaLevel, 0] });
  }
}
