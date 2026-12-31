// What is left on the stones: his helmet and his needle on his own, her mask or the coin on the one that remembers how the last night ended.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const add = (g, col, fn) => {
  g = g.index ? g.toNonIndexed() : g; const p = g.attributes.position, c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const k = fn ? fn(p.getX(i), p.getY(i), p.getZ(i)) : 1; c.set([col[0] * k, col[1] * k, col[2] * k], i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.deleteAttribute('uv'); return g;
};
const merge = parts => { const g = mergeGeometries(parts); g.computeBoundingSphere(); return g; };

export function trophyGeo() {
  const parts = [];
  const steel = [.62, .66, .74], brass = [.74, .50, .22], prof = [[.150, 0], [.158, .012], [.150, .03], [.146, .05], [.140, .13], [.128, .20], [.10, .245], [.05, .268], [0, .272]].map(q => new THREE.Vector2(q[0], q[1]));
  const helm = [add(new THREE.LatheGeometry(prof, 26), steel, (x, y, z) => y > .045 && (Math.round(Math.atan2(z, x) * 26 / 6.283) + Math.round(y * 30)) % 2 ? .55 : 1), add(new THREE.TorusGeometry(.151, .011, 6, 26).rotateX(Math.PI / 2).translate(0, .042, 0), brass)];
  for (let i = 0; i < 6; i++) helm.push(add(new THREE.SphereGeometry(.05, 7, 5).scale(.62, 1.5 - i * .13, .42).rotateZ(.5 + i * .26).translate(.0 - i * .036, .335 - i * i * .0055, 0), [.34 - i * .03, .04, .045], (x, y) => .6 + 3 * Math.max(0, y - .28)));       // what is left of the plume
  for (const g of helm) parts.push(g.rotateZ(-.42).rotateY(.5).translate(.20, .94, .02));
  const needle = [add(new THREE.CylinderGeometry(.013, .003, 1.15, 7).translate(0, .575, 0), steel), add(new THREE.TorusGeometry(.030, .010, 6, 12).scale(.7, 1.9, 1).translate(0, 1.19, 0), steel), add(new THREE.CylinderGeometry(.075, .075, .02, 10).rotateX(.12).translate(0, .93, 0), brass)];
  for (const g of needle) parts.push(g.rotateZ(.16).rotateX(-.05).translate(-.56, -.06, .16));
  return merge(parts);
}

// her porcelain face, one eye and the brow above it broken away
export function maskGeo() {
  const U = 26, V = 34, pos = [], col = [], at = (i, j) => {
    const u = i / U * 2 - 1, v = j / V * 2 - 1, w = .165 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(v + .08) / 1.08, 2.6)), .5) * (v < 0 ? 1 + v * .34 : 1);
    const nose = Math.exp(-u * u * 60) * Math.exp(-Math.pow((v + .12) / .24, 2)) * .042, socket = Math.exp(-(Math.pow((Math.abs(u) - .44) / .26, 2) + Math.pow((v - .14) / .16, 2))) * .022;
    return [u * w, v * .235, .11 * Math.sqrt(Math.max(0, 1 - u * u * .92)) + nose - socket - v * v * .03, u, v];
  };
  const eye = (u, v) => Math.pow((Math.abs(u) - .44) / .24, 2) + Math.pow((v - .14 - (Math.abs(u) - .44) * .22) / .085, 2);
  const gone = (u, v) => u > .10 + .16 * Math.sin(v * 17) + .10 * Math.sin(v * 41) && v > .02 + .10 * Math.sin(u * 23);
  const paint = (u, v) => {
    if (Math.abs(v + .52 + u * u * .16) < .035 && Math.abs(u) < .30) return [.42, .05, .06];
    const k = Math.min(1, .35 + .5 * Math.max(0, eye(u, v) - .8)) * (Math.abs(u + .30 - .10 * Math.sin(v * 13) - v * .22) < .030 && v > -.35 ? .25 : 1);
    return [.93 * k, .91 * k, .88 * k];
  };
  for (let j = 0; j < V; j++) for (let i = 0; i < U; i++) {
    const a = at(i, j), b = at(i + 1, j), c = at(i + 1, j + 1), d = at(i, j + 1), u = (a[3] + c[3]) / 2, v = (a[4] + c[4]) / 2;
    if (eye(u, v) < 1 || gone(u, v)) continue;
    for (const q of [a, b, c, a, c, d]) { pos.push(q[0], q[1], q[2]); col.push(...paint(q[3], q[4])); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
  g.computeBoundingSphere(); return g.scale(1.4, 1.4, 1.4).rotateX(-.16).rotateZ(-.26).translate(.17, 1.12, .04);
}

// the shilling he sent her away with, a tooth struck into both sides
export function shillingGeo() {
  const t = new THREE.Shape(); t.moveTo(-.055, .075); t.quadraticCurveTo(0, .045, .055, .075); t.quadraticCurveTo(.105, .06, .078, -.01); t.quadraticCurveTo(.066, -.10, .040, -.10); t.quadraticCurveTo(.026, -.03, 0, -.03); t.quadraticCurveTo(-.026, -.03, -.040, -.10); t.quadraticCurveTo(-.066, -.10, -.078, -.01); t.quadraticCurveTo(-.105, .06, -.055, .075);
  const silver = [.80, .82, .88], g = merge([
    add(new THREE.CylinderGeometry(.185, .185, .034, 36).rotateX(Math.PI / 2), silver, (x, y) => Math.hypot(x, y) > .16 ? 1 : .62),
    add(new THREE.TorusGeometry(.178, .014, 6, 40), silver),
    add(new THREE.ExtrudeGeometry(t, { depth: .052, bevelEnabled: true, bevelSize: .006, bevelThickness: .006, bevelSegments: 1, curveSegments: 6 }).translate(0, 0, -.026), silver)]);
  return g.rotateZ(.18).rotateY(.12).translate(.02, 1.155, -.02);
}
