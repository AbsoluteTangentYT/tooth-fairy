// The scales her wings lose: a fine dust that hangs in the moonlight where she has been. One draw call, the card moves it.
import * as THREE from 'three';
import { WINGS } from './textures.js';
import { mulberry } from '../../core/math.js';

const N = 640, v = new THREE.Vector3(), out = new THREE.Vector3();

export class WingDust {
  constructor(rig, U, wings) {
    this.wings = wings; this.next = 0; this.due = 0; this.rnd = mulberry(5);
    this.spots = ['upper', 'lower'].map((kind) => {
      const [lead, trail] = [WINGS[kind].lead, WINGS[kind].trail].map((pts) => new THREE.CatmullRomCurve3(pts.map(([x, y]) => new THREE.Vector3(x, y, 0))));
      return Array.from({ length: 48 }, () => { const u = 0.35 + 0.6 * this.rnd() ** 0.6; return lead.getPoint(u).lerp(trail.getPoint(u), 0.1 + 0.85 * this.rnd()); });
    });
    const g = new THREE.BufferGeometry(), attr = (name, n) => (this[name] = g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(N * n), n).setUsage(THREE.DynamicDrawUsage)).attributes[name]);
    attr('position', 3); attr('drift', 3); attr('born', 2); // born: when, and a number of its own
    this.born.array.fill(-99);
    this.mesh = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: { uTime: U.uTime, uPhase: U.uPhase, uRot: U.uRot, uDissolve: U.uDissolve },
      transparent: true, depthWrite: false,
      vertexShader: /* glsl */`
        uniform float uTime, uPhase, uRot; attribute vec3 drift; attribute vec2 born; varying vec4 vTint;
        void main() {
          float s = born.y, age = uTime - born.x, life = 2.4 + 2.2 * fract(s * 7.13), k = age / life;
          vec3 p = position + drift * (1. - exp(-age * 1.6)) / 1.6;
          p += vec3(sin(age * 1.7 + s * 40.), 0., cos(age * 1.3 + s * 57.)) * .16 * min(age, 1.5);
          p.y -= age * (.16 + .22 * fract(s * 3.7)) - .06 * sin(age * 2.6 + s * 31.);
          vec4 mv = viewMatrix * vec4(p, 1.);
          float turn = abs(sin(age * (2. + 4. * fract(s * 5.1)) + s * 80.)); // each one flashes as it tumbles
          vec3 pale = mix(vec3(.62, .68, .86), vec3(1., .9, .74), fract(s * 11.7)), ash = mix(vec3(.30, .2, .15), vec3(.07, .045, .04), fract(s * 9.3));
          float sick = clamp(uRot * 1.2, 0., 1.) * step(fract(s * 17.), .25 + uRot * .6);
          vTint = vec4(mix(pale * (.5 + 1.5 * pow(turn, 5.)), ash, sick), smoothstep(0., .08, k) * smoothstep(1., .5, k) * smoothstep(1.2, 2.6, -mv.z) * mix(.75, .9, sick));
          if (k < 0. || k > 1.) { gl_Position = vec4(2., 2., 2., 1.); gl_PointSize = 0.; return; }
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(projectionMatrix[1][1] * 540. * (.022 + .036 * fract(s * 13.1) * fract(s * 13.1)) * (1. + sick * .5) / -mv.z, 1.4, 14.);
        }`,
      fragmentShader: /* glsl */`
        varying vec4 vTint; uniform float uDissolve;
        void main() {
          float d = length(gl_PointCoord - .5) * 2.;
          gl_FragColor = vec4(vTint.rgb, vTint.a * smoothstep(1., .35, d) * (1. - uDissolve));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.mesh.frustumCulled = false;
  }

  reset() { this.born.array.fill(-99); this.born.needsUpdate = true; }

  update(dt, time) {
    if (dt <= 0) return;
    const { lag } = this.wings;
    this.due = Math.min(8, this.due + dt * (60 + 40 * Math.min(4, Math.abs(lag[0].vel) + Math.abs(lag[1].vel))));
    if (this.due < 1) return;
    for (; this.due >= 1; this.due--) {
      const i = this.next = (this.next + 1) % N, a = Math.floor(this.rnd() * 4), l = lag[a], list = this.spots[a >> 1];
      v.copy(list[Math.floor(this.rnd() * list.length)]); v.x *= l.side;
      v.applyMatrix4(l.joint.matrixWorld).toArray(this.position.array, i * 3);
      out.setFromMatrixColumn(l.joint.matrixWorld, 2).multiplyScalar(-l.x * 1.4);
      out.x += (this.rnd() - 0.5) * 0.7; out.y += (this.rnd() - 0.4) * 0.5; out.z += (this.rnd() - 0.5) * 0.7;
      out.toArray(this.drift.array, i * 3);
      this.born.array[i * 2] = time; this.born.array[i * 2 + 1] = this.rnd();
    }
    this.position.needsUpdate = this.drift.needsUpdate = this.born.needsUpdate = true;
  }
}

// Where her hem hangs over the linen the night is darkest: a soft pool that follows her and lies on the folds.
export class HemShade {
  constructor(U) {
    const pos = [], uv = [], idx = [], R = 7, S = 28;
    for (let i = 0; i <= R; i++) for (let j = 0; j < S; j++) {
      const a = (j / S) * Math.PI * 2, r = i / R;
      pos.push(Math.sin(a) * r, 0, Math.cos(a) * r); uv.push(r, 0);
      if (i < R) { const k = i * S + j, l = i * S + (j + 1) % S; idx.push(k, k + S, l, l, k + S, l + S); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    this.flat = Float32Array.from(pos); this.k = { value: 0 };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { uK: this.k, uDissolve: U.uDissolve }, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -40,
      vertexShader: 'varying float r; void main() { r = uv.x; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }',
      fragmentShader: 'varying float r; uniform float uK, uDissolve; void main() { float a = 1. - r; gl_FragColor = vec4(.006, .006, .02, a * a * (3. - 2. * a) * uK * (1. - uDissolve)); }',
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = -1;
  }

  update(hips, ground) {
    const { x, y, z } = hips, floor = ground ? ground(x, z) : 0, p = this.mesh.geometry.attributes.position;
    const up = Math.max(0, y - floor - 2.4), wide = 2.5 + up * 0.35; // the higher she flies the wider and fainter it gets
    this.k.value = 0.72 / (1 + up * up * 1.6);
    for (let i = 0; i < p.array.length; i += 3) {
      const a = x + this.flat[i] * wide, b = z + this.flat[i + 2] * wide;
      p.array[i] = a; p.array[i + 1] = (ground ? ground(a, b) : 0) + 0.02; p.array[i + 2] = b;
    }
    p.needsUpdate = true;
  }
}
