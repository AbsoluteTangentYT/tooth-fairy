// Sparks, dust, sword trails, floor marks, threads.
import * as THREE from 'three';
import { shared, NOISE } from './sculpt.js';

const V = THREE.Vector3, rnd = (a, b) => a + Math.random() * (b - a);

export class Trail {
  constructor(sc, n, color, power = 1) {
    this.max = n; n *= 4; this.n = n; this.pos = new Float32Array(n * 6); this.al = new Float32Array(n * 4); this.g = new THREE.BufferGeometry();
    this.g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); this.g.setAttribute('a', new THREE.BufferAttribute(this.al, 2));
    const I = []; for (let i = 0; i < n - 1; i++) { const o = i * 2; I.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); } this.g.setIndex(I);
    this.m = new THREE.Mesh(this.g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: 2, blending: THREE.AdditiveBlending, uniforms: { c: { value: new THREE.Color(color) }, p: { value: power } },
      vertexShader: 'attribute vec2 a;varying vec2 u;void main(){u=a;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}',
      fragmentShader: 'varying vec2 u;uniform vec3 c;uniform float p;void main(){float e=pow(u.y,2.2)*.9+smoothstep(.86,1.,u.y)*1.6;gl_FragColor=vec4(c*e*u.x*u.x*p,1.);}' }));
    this.m.frustumCulled = false; sc.add(this.m); this.pts = [];
  }
  push(b, t, k) { this.pts.unshift({ b: b.clone(), t: t.clone(), k }); if (this.pts.length > this.max) this.pts.pop(); }
  update(dt) {
    const P = this.pts; let any = false; for (const p of P) { p.k -= dt * 5.5; if (p.k > 0) any = true; }
    this.m.visible = any; if (!any) { P.length = 0; return; }
    const L = P.length - 1, cr = (a, b, c, d, f) => 0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f * f * f);
    for (let i = 0; i < this.n; i++) { const s = i / (this.n - 1) * L, j = Math.min(Math.floor(s), Math.max(0, L - 1)), f = s - j, p0 = P[Math.max(0, j - 1)], p1 = P[j], p2 = P[Math.min(L, j + 1)], p3 = P[Math.min(L, j + 2)], o = i * 6, q = i * 4, k = Math.max(0, p1.k + (p2.k - p1.k) * f); this.pos[o] = cr(p0.b.x, p1.b.x, p2.b.x, p3.b.x, f); this.pos[o + 1] = cr(p0.b.y, p1.b.y, p2.b.y, p3.b.y, f); this.pos[o + 2] = cr(p0.b.z, p1.b.z, p2.b.z, p3.b.z, f); this.pos[o + 3] = cr(p0.t.x, p1.t.x, p2.t.x, p3.t.x, f); this.pos[o + 4] = cr(p0.t.y, p1.t.y, p2.t.y, p3.t.y, f); this.pos[o + 5] = cr(p0.t.z, p1.t.z, p2.t.z, p3.t.z, f); this.al[q] = k; this.al[q + 1] = 0; this.al[q + 2] = k; this.al[q + 3] = 1; }
    this.g.attributes.position.needsUpdate = true; this.g.attributes.a.needsUpdate = true;
  }
}

export class FX {
  constructor(eng, world) {
    this.eng = eng; this.world = world; const sc = eng.scene; this.sc = sc;
    const n = this.n = 1400; this.p = []; for (let i = 0; i < n; i++) this.p.push({ l: 0 }); this.pi = 0;
    this.pp = new Float32Array(n * 3); this.pc = new Float32Array(n * 4); const g = this.pg = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.pp, 3)); g.setAttribute('c', new THREE.BufferAttribute(this.pc, 4));
    this.pm = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { h: { value: 1080 } }, vertexShader: 'attribute vec4 c;varying vec3 k;uniform float h;void main(){k=c.rgb;vec4 p=viewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_PointSize=c.a>0.?max(1.,c.a*h/-p.z):0.;}', fragmentShader: 'varying vec3 k;void main(){float d=length(gl_PointCoord-.5)*2.;float a=smoothstep(1.,.0,d);gl_FragColor=vec4(k*(a*a+smoothstep(.45,.1,d)*.8),1.);}' })); this.pm.frustumCulled = false; sc.add(this.pm);
    const s = this.sn = 500; this.s = []; for (let i = 0; i < s; i++) this.s.push({ l: 0 }); this.sidx = 0; this.sp = new Float32Array(s * 6); this.scol = new Float32Array(s * 6); const sg = this.sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(this.sp, 3)); sg.setAttribute('color', new THREE.BufferAttribute(this.scol, 3));
    this.sm = new THREE.LineSegments(sg, new THREE.LineBasicMaterial({ vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false })); this.sm.frustumCulled = false; sc.add(this.sm);
    // solid bits: porcelain shards and coins thrown about
    this.bits = []; const bm = this.bm = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ roughness: 0.4 }), 160); bm.frustumCulled = false; bm.castShadow = false; for (let i = 0; i < 160; i++) { this.bits.push({ l: 0, p: new V(), v: new V(), r: new THREE.Euler(), s: 0 }); bm.setMatrixAt(i, new THREE.Matrix4().makeScale(0, 0, 0)); bm.setColorAt(i, new THREE.Color(1, 1, 1)); } this.bi = 0; sc.add(bm);
    // floor marks
    this.marks = []; const mg = new THREE.PlaneGeometry(2, 2); mg.rotateX(-Math.PI / 2);
    for (let i = 0; i < 26; i++) { const m = new THREE.Mesh(mg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...shared, k: { value: 0 }, a: { value: 0 }, ty: { value: 0 }, c: { value: new THREE.Color() }, as: { value: 1 } }, vertexShader: 'varying vec2 u;void main(){u=position.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec2 u;uniform float k,a,ty,uTime,as;uniform vec3 c;${NOISE} void main(){float d=length(u),r=0.;float n=vn(vec3(u*7.,uTime*1.5));
        if(ty<.5){ r=smoothstep(.05,.0,abs(d-.95))*1.5+smoothstep(1.,.96,d)*(.10+.12*n)+smoothstep(.045,0.,abs(d-k*.95))*1.1*step(d,1.); }
        else if(ty<1.5){ float w=.10+.10*(1.-k);float e=smoothstep(w,0.,abs(d-k*.9))*step(d,1.);r=e*(.6+.9*n)*2.; }
        else if(ty<2.5){ float e=max(abs(u.x),0.);float y=u.y*.5+.5;r=(smoothstep(1.,.86,e)*.20+smoothstep(.14,0.,abs(e-.92))*.9)*smoothstep(0.,.05,y)*smoothstep(1.,.93,y)+step(y,k)*smoothstep(1.,.5,e)*.35; }
        else { float e=exp(-d*d*5.)*(.5+.5*n);r=e; }
        gl_FragColor=vec4(c*r*a,1.);}` })); m.visible = false; m.renderOrder = 2; sc.add(m); this.marks.push({ m, t: 1, d: 1, on: false }); eng.noMirror.push(m); }
    // red threads
    this.th = []; for (let i = 0; i < 3; i++) { const g2 = new THREE.BufferGeometry(); g2.setAttribute('position', new THREE.BufferAttribute(new Float32Array(25 * 6), 3)); const I = []; for (let j = 0; j < 24; j++) { const o = j * 2; I.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); } g2.setIndex(I); const m = new THREE.Mesh(g2, new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 0.12, 0.2), side: 2, fog: false })); m.visible = false; m.frustumCulled = false; sc.add(m); this.th.push(m); }
    this.shake = 0; this.stop = 0; this.slow = 0; this.slowK = 1; this.hurt = 0; this.white = 0; this.wcol = new THREE.Color(1, 1, 1); this.zoom = 0; this.rb = 0;
  }
  dot(x, y, z, vx, vy, vz, r, g, b, size, life, grav = 0, drag = 1, grow = 0) { const p = this.p[this.pi]; this.pi = (this.pi + 1) % this.n; p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz; p.r = r; p.g = g; p.b = b; p.s = size; p.l = life; p.L = life; p.gr = grav; p.d = drag; p.w = grow; }
  streak(x, y, z, vx, vy, vz, r, g, b, life, grav = 14) { const p = this.s[this.sidx]; this.sidx = (this.sidx + 1) % this.sn; p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz; p.r = r; p.g = g; p.b = b; p.l = life; p.L = life; p.gr = grav; }
  sparks(v, n, sp, c = [3, 2, 0.9], dir = null) { for (let i = 0; i < n; i++) { const a = rnd(0, 6.28), u = rnd(-0.6, 1), s = Math.sqrt(1 - u * u), k = sp * rnd(0.3, 1); let x = Math.cos(a) * s, y = u, z = Math.sin(a) * s; if (dir) { x = x * 0.6 + dir.x; y = y * 0.6 + dir.y; z = z * 0.6 + dir.z; } this.streak(v.x, v.y, v.z, x * k, y * k, z * k, c[0], c[1], c[2], rnd(0.16, 0.5)); } }
  puff(v, n, sp, c, size = 0.3, life = 0.8, up = 0.6) { for (let i = 0; i < n; i++) { const a = rnd(0, 6.28), k = sp * rnd(0.3, 1); this.dot(v.x, v.y, v.z, Math.cos(a) * k, rnd(0, up) * sp * 0.6, Math.sin(a) * k, c[0], c[1], c[2], size * rnd(0.5, 1.2), life * rnd(0.6, 1.2), -0.3, 2.2, 1.2); } }
  glitter(v, n, sp, c, life = 1) { for (let i = 0; i < n; i++) { const a = rnd(0, 6.28), u = rnd(-1, 1), s = Math.sqrt(1 - u * u), k = sp * rnd(0.1, 1); this.dot(v.x, v.y, v.z, Math.cos(a) * s * k, u * k + 0.6, Math.sin(a) * s * k, c[0], c[1], c[2], rnd(0.03, 0.09), life * rnd(0.4, 1.3), 2.4, 1.6); } }
  shards(v, n, sp, color, size = 0.05, dir = null) { for (let i = 0; i < n; i++) { const b = this.bits[this.bi]; b.p.copy(v); b.v.set(rnd(-1, 1) * sp, rnd(0.2, 1.1) * sp, rnd(-1, 1) * sp); if (dir) b.v.addScaledVector(dir, sp); b.r.set(rnd(0, 6), rnd(0, 6), 0); b.l = rnd(1.2, 2.6); b.s = size * rnd(0.4, 1.4); this.bm.setColorAt(this.bi, new THREE.Color(color)); this.bi = (this.bi + 1) % 160; } if (this.bm.instanceColor) this.bm.instanceColor.needsUpdate = true; }
  // type 0 circle that fills, 1 shock ring, 2 line (x,z start, yaw, width, length), 3 soft glow
  mark(type, x, z, size, dur, color, opt = {}) { let m = this.marks.find(q => !q.on) || this.marks[0]; m.on = true; m.t = 0; m.d = dur; m.type = type; const u = m.m.material.uniforms; u.ty.value = type; u.c.value.set(...color); m.m.visible = true; m.m.rotation.y = opt.yaw || 0;
    if (type === 2) { m.m.position.set(x + Math.sin(opt.yaw) * opt.len / 2, 0.06, z + Math.cos(opt.yaw) * opt.len / 2); m.m.scale.set(size, 1, opt.len / 2); } else { m.m.position.set(x, 0.05 + Math.random() * 0.02, z); m.m.scale.set(size, 1, size); } m.fade = opt.fade ?? 0.12; return m; }
  thread(i, a, b, w = 0.03, sag = 0) { const m = this.th[i]; if (!a) { m.visible = false; return; } m.visible = true; const p = m.geometry.attributes.position, c = this.eng.cam.position, d = new V().subVectors(b, a), s = new V(), q = new V();
    for (let j = 0; j <= 24; j++) { const t = j / 24; q.copy(a).addScaledVector(d, t); q.y -= Math.sin(t * Math.PI) * sag; q.y += Math.sin(t * 30 + shared.uTime.value * 40) * 0.02 * (1 - sag); s.subVectors(c, q).cross(d).normalize().multiplyScalar(w); p.setXYZ(j * 2, q.x + s.x, q.y + s.y, q.z + s.z); p.setXYZ(j * 2 + 1, q.x - s.x, q.y - s.y, q.z - s.z); } p.needsUpdate = true; }
  kick(shake, stop = 0) { this.shake = Math.max(this.shake, shake); this.stop = Math.max(this.stop, stop); }
  slowmo(t, k) { this.slow = t; this.slowK = k; }
  update(dt) {
    const P = this.p; for (let i = 0; i < this.n; i++) { const p = P[i], o = i * 3, q = i * 4; if (p.l <= 0) { this.pc[q + 3] = 0; continue; } p.l -= dt; const k = Math.exp(-p.d * dt); p.vx *= k; p.vz *= k; p.vy = p.vy * k - p.gr * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.y < 0.03) { p.y = 0.03; p.vy *= -0.3; } const f = Math.max(0, p.l / p.L), e = f * f * (3 - 2 * f); this.pp[o] = p.x; this.pp[o + 1] = p.y; this.pp[o + 2] = p.z; this.pc[q] = p.r * e; this.pc[q + 1] = p.g * e; this.pc[q + 2] = p.b * e; this.pc[q + 3] = p.s * (1 + p.w * (1 - f)); }
    this.pg.attributes.position.needsUpdate = true; this.pg.attributes.c.needsUpdate = true; this.pm.material.uniforms.h.value = this.eng.main.height;
    const S = this.s; for (let i = 0; i < this.sn; i++) { const p = S[i], o = i * 6; if (p.l <= 0) { this.scol.fill(0, o, o + 6); continue; } p.l -= dt; p.vy -= p.gr * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.y < 0.02) { p.y = 0.02; p.vy *= -0.45; p.vx *= 0.6; p.vz *= 0.6; } const f = Math.max(0, p.l / p.L), h = 0.035; this.sp[o] = p.x; this.sp[o + 1] = p.y; this.sp[o + 2] = p.z; this.sp[o + 3] = p.x - p.vx * h; this.sp[o + 4] = p.y - p.vy * h; this.sp[o + 5] = p.z - p.vz * h; this.scol[o] = p.r * f * 2; this.scol[o + 1] = p.g * f * 2; this.scol[o + 2] = p.b * f * 2; this.scol[o + 3] = this.scol[o + 4] = this.scol[o + 5] = 0; }
    this.sg.attributes.position.needsUpdate = true; this.sg.attributes.color.needsUpdate = true;
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new V(); let any = false; for (let i = 0; i < 160; i++) { const b = this.bits[i]; if (b.l <= 0 && b.s === 0) continue; any = true; b.l -= dt; b.v.y -= 15 * dt; b.p.addScaledVector(b.v, dt); if (b.p.y < 0.04) { b.p.y = 0.04; b.v.y *= -0.4; b.v.x *= 0.7; b.v.z *= 0.7; } else { b.r.x += dt * 9; b.r.y += dt * 7; } if (b.l <= 0) b.s = 0; const s = b.s * Math.min(1, Math.max(0, b.l * 3)); M.compose(b.p, q.setFromEuler(b.r), sc.set(s, s * 0.5, s)); this.bm.setMatrixAt(i, M); } if (any) this.bm.instanceMatrix.needsUpdate = true;
    for (const m of this.marks) { if (!m.on) continue; m.t += dt; const k = Math.min(1, m.t / m.d), u = m.m.material.uniforms; u.k.value = m.type === 1 ? 1 - Math.pow(1 - k, 1.7) : k; u.a.value = m.type === 1 ? (1 - k) * (1 - k) * 1.4 : m.type === 3 ? (1 - k) : Math.min(1, m.t * 8) * (k >= 1 ? Math.max(0, 1 - (m.t - m.d) / m.fade) : 1); if (m.t > m.d + (m.type === 0 || m.type === 2 ? m.fade : 0)) { m.on = false; m.m.visible = false; } }
    this.shake *= Math.exp(-dt * 7); this.hurt *= Math.exp(-dt * 2.6); this.white *= Math.exp(-dt * 7); this.zoom *= Math.exp(-dt * 6); this.rb *= Math.exp(-dt * 6);
  }
  clearMarks() { for (const m of this.marks) { m.on = false; m.m.visible = false; } for (let i = 0; i < 3; i++) this.thread(i, null); }
}
