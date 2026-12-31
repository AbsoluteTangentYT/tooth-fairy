// Rot. Every tooth in the churchyard goes bad at its own pace, stains the linen round it, and the worst ones fall to pieces.
// Morning washes it out from the window across the field.
import * as THREE from 'three';
import { clamp, smooth } from './noise.js';

const WORST = 8, FIRST = .35, STEP = .078;

export function createDecay(game, terrain, props, maw, sky) {
  const d = sky.visDir, l = Math.hypot(d.x, d.z), dx = d.x / l, dz = d.z / l;
  const amount = (s, k) => clamp(k * (2.4 - 1.4 * s.pace), 0, s.pace < .34 && !s.grave ? 1 : .79);   // all of them start with the first blow, pace 0 is the fastest. Above .8 the crown breaks off: only a third of them, the rest keep their epitaphs
  const look = new THREE.Vector3();
  let peak = 0, i = 0, fallen = 0, rest = 0, doomed = null, doomT = 0;
  return {
    get peak() { return peak; },
    // is the linen bad here?
    foul: (x, z) => props.stones.some(s => s.stain > .3 && Math.hypot(s.x - x, s.z - z) < s.stain * .9),
    update(dt) {
      const rot = game.rot, wash = rot?.wash || 0, level = rot?.level || 0, front = 70 - 125 * wash, stones = props.stones, p = game.player?.pos;
      peak = rot?.night ?? level;                                                    // while it washes: the level the night ended with
      terrain.uniforms.uWash.value = front;
      const clean = s => wash > 0 ? smooth(front - 4, front + 4, s.x * dx + s.z * dz) : 0;
      for (let n = wash > 0 ? stones.length : 7; n > 0; n--) {                         // a few of them per picture are enough
        const s = stones[i = (i + 1) % stones.length]; if (s.hid || s.wait || (s.dead && !s.stump)) continue;
        s.rot = Math.max(s.stump ? .9 : 0, amount(s, peak)) * (1 - clean(s)); props.setRot(s, s.rot);
        if (wash > 0 || s.rot < .1) continue;
        const R = s.h * (.42 + 2.1 * Math.pow(s.rot, .8)); if (R > s.stain + .12) { s.stain = R; terrain.rot(s.x, s.z, R, .62 + .38 * s.rot); }
      }
      // the worst ones, one by one, never beside the knight
      rest -= dt;
      if (doomed) {
        doomT -= dt; const k = 1 - doomT / .7; doomed.rx += Math.sin(k * 61) * .010 * k; doomed.rz += Math.cos(k * 53) * .012 * k; props.setStone(doomed, k * .06);
        if (doomed.dead) doomed = null; else if (doomT <= 0) { props.crumble(doomed); doomed = null; rest = 1.6; }
      } else if (!wash && fallen < WORST && rest <= 0 && peak > FIRST + fallen * STEP) {
        let best = null, least = 9; const c = game.camera; if (c) c.getWorldDirection(look);
        for (const s of stones) {
          if (s.dead || s.grave || s.rise < 1 || (p && Math.hypot(s.x - p.x, s.z - p.z) < 4.5)) continue;
          const ex = s.x - (c?.position.x || 0), ez = s.z - (c?.position.z || 0), seen = (ex * look.x + ez * look.z) / (Math.hypot(ex, ez) * Math.hypot(look.x, look.z) || 1) > .82;
          const v = s.pace + (seen ? 0 : 1); if (v < least) { least = v; best = s; }                  // where he is looking, if there is one
        }
        if (best) { doomed = best; doomT = .7; fallen++; } else rest = .5;
      }
      maw.setRot(wash > 0 ? peak * (1 - wash) : peak);
      sky.U.uRot.value = peak * (1 - wash);
    },
    reset() { peak = 0; fallen = 0; rest = 0; doomed = null; },
  };
}
