// Four moth wings in one skinned mesh. The joints flap them, the shader bends the membrane, this file feeds it the lag.
import * as THREE from 'three';
import { SkinBuilder, gridGeometry, pipe } from './shape.js';
import { WINGS, wingAtlasUV, wingVeins } from './textures.js';
import { mulberry } from '../../core/math.js';

const inv = new THREE.Matrix4(), v = new THREE.Vector3(), n = new THREE.Vector3(), t = new THREE.Vector3();

export class Wings {
  constructor(rig, mats) {
    this.rig = rig; this.uniforms = mats.wingUniforms; this.slits = 0;
    const b = new SkinBuilder(rig), attr = [], local = [];
    for (const [kind, joint, cols, rows] of [['upper', 'wingU', 46, 30], ['lower', 'wingL', 40, 24]]) {
      const curve = (pts) => new THREE.CatmullRomCurve3(pts.map(([x, y]) => new THREE.Vector3(x, y, 0)));
      const lead = curve(WINGS[kind].lead), trail = curve(WINGS[kind].trail), a = new THREE.Vector3(), c = new THREE.Vector3();
      const reach = lead.getPoint(1).length(), low = kind === 'lower' ? 1 : 0;
      const geo = gridGeometry(cols, rows, (u, w, p) => { lead.getPoint(u, a); trail.getPoint(u, c); p.lerpVectors(a, c, w); });
      let pos = geo.attributes.position, uv = geo.attributes.uv;
      for (let i = 0; i < pos.count; i++) {
        const u = uv.getX(i), w = uv.getY(i), x = pos.getX(i), y = pos.getY(i);
        attr.push([Math.min(Math.hypot(x, y) / reach, 1.1), Math.min(1, Math.min(w, 1 - w) * 5, (1 - u) * 5), low]);
        local.push([x, y]);
        uv.setXY(i, ...wingAtlasUV(kind, x, y));
      }
      const both = (part, count) => {
        b.add(part, joint + 'L');
        b.add(part, joint + 'R', { scale: [-1, 1, 1] });
        const start = attr.length - count;
        for (let i = 0; i < count; i++) { attr.push([...attr[start + i]]); local.push(local[start + i]); }
        for (let i = 0; i < count; i++) { attr[start + i][3] = 1; attr[start + count + i][3] = -1; }
      };
      both(geo, pos.count);
      // What stands up from the membrane. In the attribute its distance to the edge is 2 for veins, 2.4 for the front rib, 3 for fur.
      const raised = (part, mark) => {
        pos = part.attributes.position; uv = part.attributes.uv;
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i), y = pos.getY(i);
          attr.push([Math.min(Math.hypot(x, y) / reach, 1.1), mark, low]);
          local.push([x, y]);
          uv.setXY(i, ...wingAtlasUV(kind, x, y));
        }
        both(part, pos.count);
      };
      const rib = (t) => 0.03 * (1 - t) ** 1.3 + 0.007;
      raised(pipe(Array.from({ length: 12 }, (_, i) => lead.getPoint(i / 11 * (low ? 0.2 : 0.95)).multiplyScalar(0.994)), rib, { seg: 6, rows: 28 }), 2.4);
      for (const { pts, r0, r1, branch } of wingVeins(kind)) raised(pipe(pts, (t) => (r0 + (r1 - r0) * t) * 0.72, { seg: 4, rows: branch ? 10 : 18 }), 2);
      raised(this.fur(kind, lead), 3);
    }
    this.mesh = b.build(mats.wing);
    const w = new Float32Array(attr.length * 4), l = new Float32Array(attr.length * 2);
    attr.forEach(([span, edge, low, side], i) => { w.set([span, edge, side, low], i * 4); l.set(local[i], i * 2); });
    this.mesh.geometry.setAttribute('wing', new THREE.BufferAttribute(w, 4));
    this.mesh.geometry.setAttribute('wingAt', new THREE.BufferAttribute(l, 2));
    this.lag = ['wingUL', 'wingUR', 'wingLL', 'wingLR'].map((j, i) => ({
      joint: rig.joints[j], side: i % 2 ? -1 : 1, x: 0, vel: 0, last: new THREE.Vector3(), tip: i < 2 ? new THREE.Vector3(i % 2 ? -3 : 3, 1.5, 0) : new THREE.Vector3(i % 2 ? -1.8 : 1.8, -1.6, 0), fresh: true,
    }));
  }

  // Tufts at the root and along the front edge, thick where the wing leaves the body.
  fur(kind, lead) {
    const rnd = mulberry(kind === 'upper' ? 31 : 32), up = kind === 'upper', N = up ? 520 : 300, pos = [], nor = [], idx = [], p = new THREE.Vector3(), d = new THREE.Vector3(), s = new THREE.Vector3(), q = new THREE.Vector3();
    for (let i = 0; i < N; i++) {
      const face = i % 2 ? 1 : -1, rim = i < N * 0.45, k = rnd();
      if (rim) { lead.getPoint(k ** 1.4 * (up ? 0.62 : 0.17), p); d.set(p.x, p.y, 0).normalize().multiplyScalar(0.8); d.y += 0.35 + rnd() * 0.5; d.x += rnd() * 0.4; } else {
        const a = (up ? 0.42 : -0.75) + (rnd() - 0.5) * (up ? 1.5 : 1.9), r = 0.04 + k ** 1.3 * 0.62;
        p.set(Math.cos(a) * r, Math.sin(a) * r, 0); d.set(Math.cos(a), Math.sin(a) - 0.25, 0);
      }
      d.z = face * (0.25 + rnd() * 0.45); d.normalize();
      const long = (rim ? 0.09 : 0.13) * (0.7 + rnd() * 0.9) * (1 - k * 0.45), wide = 0.011 + rnd() * 0.012;
      s.set(-d.y, d.x, 0).normalize(); p.z += face * 0.008;
      const at = pos.length / 3;
      pos.push(p.x - s.x * wide, p.y - s.y * wide, p.z, p.x + s.x * wide, p.y + s.y * wide, p.z);
      q.copy(p).addScaledVector(d, long * 0.55); q.z += face * 0.012; pos.push(q.x - s.x * wide * 0.7, q.y - s.y * wide * 0.7, q.z, q.x + s.x * wide * 0.7, q.y + s.y * wide * 0.7, q.z);
      q.copy(p).addScaledVector(d, long); q.y -= long * 0.16; pos.push(q.x, q.y, q.z);
      for (let j = 0; j < 5; j++) nor.push(d.x * 0.35 + (j % 2 ? 0.3 : -0.3) * s.x, d.y * 0.35 + (j % 2 ? 0.3 : -0.3) * s.y, face * 0.85);
      idx.push(at, at + 1, at + 2, at + 1, at + 3, at + 2, at + 2, at + 3, at + 4);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); g.setIndex(idx);
    return g;
  }

  // His blade goes through the membrane: a slit there, for good.
  slash(at, side, long, lean) {
    const w = this.mesh.geometry.attributes.wing.array, l = this.mesh.geometry.attributes.wingAt.array;
    let best = 1e9, x = 0, y = 0, id = 0;
    for (const low of [0, 1]) {
      v.copy(at).applyMatrix4(inv.copy(this.lag[low * 2 + (side > 0 ? 0 : 1)].joint.matrixWorld).invert());
      for (let i = 0; i < w.length / 4; i++) {
        if (w[i * 4 + 2] !== side || w[i * 4 + 3] !== low || w[i * 4 + 1] < 0.3) continue;
        const d = Math.hypot(l[i * 2] * side - v.x, l[i * 2 + 1] - v.y) + Math.abs(v.z) * 0.5;
        if (d < best) { best = d; x = l[i * 2] * side; y = l[i * 2 + 1]; id = side * (1 + low); }
      }
    }
    const i = this.slits++ % 8;
    this.uniforms.uSlits.value[i].set(x, y, Math.cos(lean) * long, Math.sin(lean) * long);
    this.uniforms.uSlitIn.value[i] = id;
  }

  mend() { this.slits = 0; this.uniforms.uSlitIn.value.fill(0); }

  reset() { for (const l of this.lag) { l.x = l.vel = 0; l.fresh = true; } }

  update(dt) {
    if (dt <= 0) return;
    const h = Math.min(dt, 0.04);
    for (const l of this.lag) {
      v.copy(l.tip).applyMatrix4(l.joint.matrixWorld);
      n.set(0, 0, 1).transformDirection(l.joint.matrixWorld);
      const speed = l.fresh ? 0 : t.subVectors(v, l.last).dot(n) / dt;
      l.last.copy(v); l.fresh = false;
      const goal = Math.max(-1.25, Math.min(1.25, -speed * 0.075));
      l.vel += ((goal - l.x) * 130 - l.vel * 15) * h;
      l.x += l.vel * h;
    }
    const [a, b, c, d] = this.lag;
    this.uniforms.uBendU.value.set(a.x, b.x, a.vel * -0.012, b.vel * -0.012);
    this.uniforms.uBendL.value.set(c.x, d.x, c.vel * -0.012, d.vel * -0.012);
  }
}
