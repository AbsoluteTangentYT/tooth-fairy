import * as THREE from 'three';

// Staging: which camera tells which moment. Gameplay never waits for it longer than the moment lasts.
export function createDirector(G) {
  const cam = G.cam;
  const P = () => G.player?.pos || ZERO;
  const B = () => G.boss?.pos || ZERO;
  const ZERO = new THREE.Vector3(0, 0, 0);
  const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3(), headPos = new THREE.Vector3();
  const side = new THREE.Vector3(), toP = new THREE.Vector3();
  let t = 0, beat = 0, timers = [];

  const after = (sec, fn) => timers.push({ t: sec, fn });

  function head(out) {
    const h = G.bossModel?.points?.head;
    if (h?.getWorldPosition) return h.getWorldPosition(out);
    return out.copy(B()).setY((B().y || 0) + 3.6);
  }
  // a frame that is attached to the line between her and the knight
  function axes() {
    toP.subVectors(P(), B()).setY(0);
    if (toP.lengthSq() < 0.01) toP.set(0, 0, 1);
    toP.normalize();
    side.set(toP.z, 0, -toP.x);
  }
  const rel = (from, along, across, up) => (out) => {
    out.copy(from()).setY(0).addScaledVector(toP, along).addScaledVector(side, across);
    const r = Math.hypot(out.x, out.z), max = (G.arenaRadius || 24) - 0.8;      // never behind the wall of teeth
    if (r > max) { out.x *= max / r; out.z *= max / r; }
    return out.setY(up);
  };
  // turn that frame, as little as possible, until a camera this far away stands inside the wall of teeth (and not in her skirts)
  function turnInside(from, dist, across = 0, clearOfHer = 0) {
    const max = (G.arenaRadius || 24) - 1.6, x = toP.x, z = toP.z, b = B();
    let i = 0;
    for (; i < 17; i++) {
      const a = Math.ceil(i / 2) * 0.4 * (i % 2 ? 1 : -1), c = Math.cos(a), s = Math.sin(a);
      toP.set(x * c + z * s, 0, z * c - x * s);
      const cx = from.x + toP.x * dist + toP.z * across, cz = from.z + toP.z * dist - toP.x * across;
      if (Math.hypot(cx, cz) < max && Math.hypot(cx - b.x, cz - b.z) >= clearOfHer) break;
    }
    if (i === 17) toP.set(x, 0, z);
    side.set(toP.z, 0, -toP.x);
  }
  // which side of the pair has more room for a camera
  function roomy() {
    const b = B(), s = b.x * side.x + b.z * side.z;
    return s > 4 ? -1 : 1;
  }

  // ------------------------------------------------------------- title
  function title() {
    axes();
    let clock = 0;
    cam.playShot({
      time: 1, hold: true, fovFrom: 38,
      from: (o) => {
        clock += G.rawDt || 0.016;
        return o.set(-1.35 + Math.sin(clock * 0.11) * 0.7, 1.25 + Math.sin(clock * 0.17) * 0.22, B().z + 8.4 + Math.sin(clock * 0.07) * 0.6);
      },
      lookFrom: (o) => { head(headPos); return o.set(B().x - 1.95 + Math.sin(clock * 0.13) * 0.12, 2.75 + (headPos.y - 3.6) * 0.15, B().z); },
    });
  }

  // ------------------------------------------------------------- intro: she comes down out of the moon
  function intro() {
    axes();
    const p = P().clone(), b = B().clone().setY(0);
    const back = { time: 1.75, fovFrom: 44, fovTo: 40, blend: 0.9,
      from: (o) => o.copy(P()).addScaledVector(toP, 3.4).addScaledVector(side, -1.15).setY(1.75),
      to: (o) => o.copy(P()).addScaledVector(toP, 4.7).addScaledVector(side, -0.55).setY(2.35),
      lookFrom: (o) => o.copy(b).setY(2.7), lookTo: (o) => o.copy(b).setY(2.5) };
    const face = { time: 1.75, fovFrom: 34, fovTo: 27, next: back,
      from: (o) => o.copy(b).addScaledVector(toP, 5.2).addScaledVector(side, 1.7).setY(1.5),
      to: (o) => o.copy(b).addScaledVector(toP, 4.7).addScaledVector(side, 1.0).setY(1.9),
      lookFrom: (o) => head(o).add(tmp2.set(0, -0.5, 0)), lookTo: (o) => head(o).add(tmp2.set(0, -0.1, 0)) };
    const landing = { time: 1.75, fovFrom: 40, fovTo: 36, next: face, ease: 'out',
      from: (o) => o.copy(b).addScaledVector(toP, 6.6).addScaledVector(side, -2.6).setY(0.32),
      to: (o) => o.copy(b).addScaledVector(toP, 5.8).addScaledVector(side, -2.0).setY(0.42),
      lookFrom: (o) => head(o).add(tmp2.set(0, -1.2, 0)) };
    cam.playShot({ time: 1.85, fovFrom: 50, fovTo: 46, next: landing,
      from: (o) => o.copy(p).addScaledVector(toP, 3.1).addScaledVector(side, 1.25).setY(0.62),
      to: (o) => o.copy(p).addScaledVector(toP, 3.9).addScaledVector(side, 1.05).setY(0.85),
      lookFrom: (o) => o.copy(p).addScaledVector(toP, -5).setY(4.4),
      lookTo: (o) => o.copy(p).addScaledVector(toP, -5).setY(3.5) });
    G.emit('intro:beat', { name: 'moon' });
    after(3.4, () => { G.emit('intro:beat', { name: 'land' }); G.shake(0.35, 0.5); });
    after(3.7, () => G.emit('intro:beat', { name: 'name' }));
    after(5.4, () => G.emit('intro:beat', { name: 'point' }));
  }

  // ------------------------------------------------------------- she changes
  function phaseCut(d) {
    const to = d.phase || 2;
    axes();
    const burst = to === 3 ? 2.0 : 2.6;
    const s = roomy() * (to === 3 ? -1 : 1);
    // from the side of the line between them, so that the knight never stands in the picture
    const out = { time: 1.0, fovFrom: 46, fovTo: 54, blend: 0.75,
      from: (o) => rel(B, 4.4, 3.6 * s, 0.9)(o), to: (o) => rel(B, 6.4, 4.4 * s, 1.3)(o),
      lookFrom: (o) => head(o), lookTo: (o) => head(o) };
    // the veil: low and nearly in front of her, she folds towards the lens; the mask: from the side
    const [a0, c0, u0, a1, c1, u1, f0, f1] = to === 3 ? [3.9, 4.7, 1.0, 3.6, 3.7, 1.35, 42, 29] : [5.0, 2.7, 0.55, 4.1, 1.9, 0.75, 46, 34];
    after(0.15, () => cam.playShot({ time: burst - 0.1, fovFrom: f0, fovTo: f1, next: out,
      from: (o) => rel(B, a0, c0 * s, u0)(o), to: (o) => rel(B, a1, c1 * s, u1)(o),
      lookFrom: (o) => head(o).add(tmp2.set(0, -0.6, 0)), lookTo: (o) => head(o).add(tmp2.set(0, -0.15, 0)) }));
    after(burst + 0.05, () => { G.shake(1, 1.5); G.hitstop(0.08); G.rumble(1, 1, 900); });
  }

  // ------------------------------------------------------------- say aah
  function grabbed() {
    axes();
    cam.playShot({ time: 1.75, fovFrom: 44, fovTo: 32, ease: 'out', blend: 0.55,
      from: (o) => rel(B, 1.5, 4.6 * roomy(), 2.5)(o), to: (o) => rel(B, 1.1, 3.7 * roomy(), 2.9)(o),
      lookFrom: (o) => { head(o); o.lerp(tmp.copy(P()).setY(P().y + 1.2), 0.45); return o; } });
  }

  // ------------------------------------------------------------- the end, either way
  function dead() {
    axes();
    const p = P().clone().setY(0);
    turnInside(p, 2.3, 2.6, 3.6);
    cam.playShot({ time: 5.5, hold: true, fovFrom: 46, fovTo: 34, ease: 'out',
      from: (o) => o.copy(p).addScaledVector(toP, 2.7).addScaledVector(side, 2.3).setY(1.7),
      to: (o) => o.copy(p).addScaledVector(toP, 1.9).addScaledVector(side, 2.9).setY(0.55),
      lookFrom: (o) => o.copy(p).setY(0.7), lookTo: (o) => { head(o); return o.lerp(tmp.copy(p).setY(0.4), 0.55); } });
  }
  function victory() {
    axes();
    const b = B().clone().setY(0), p = P().clone().setY(0);
    const far = Math.min(p.distanceTo(b), 7);
    turnInside(b, 7.2 + far);
    const dir = toP.clone(), right = side.clone(), mid = p.clone().lerp(b, 0.35);
    const wide = { time: 14, hold: true, fovFrom: 40, fovTo: 46, ease: 'out',
      from: (o) => o.copy(p).addScaledVector(dir, 2.6).addScaledVector(right, 1.7).setY(0.8),
      to: (o) => o.copy(mid).addScaledVector(dir, 7.2 + far * 0.35).addScaledVector(right, 3.2).setY(3.6),
      lookFrom: (o) => o.copy(p).setY(1.7).addScaledVector(dir, -2),
      lookTo: (o) => o.copy(b).addScaledVector(right, -3.2).setY(2.5) };        // the ledger stands on the left
    axes(); turnInside(b, 6.7);
    G.slowmo(0.28, 1.5);
    cam.playShot({ time: 6.6, fovFrom: 30, fovTo: 42, next: wide, ease: 'out',
      from: (o) => o.copy(b).addScaledVector(toP, 4.6).addScaledVector(side, 1.6).setY(1.2),
      to: (o) => o.copy(b).addScaledVector(toP, 5.6).addScaledVector(side, -3.6).setY(1.9),
      lookFrom: (o) => head(o), lookTo: (o) => { head(o); o.y = Math.max(1.2, o.y * 0.8); return o; } });
  }

  G.on('state', ({ from, to }) => {
    timers = [];
    if (to === 'title') title();
    else if (to === 'intro') intro();
    else if (to === 'fight') { if (from === 'intro') cam.clearShot(0.8); else cam.clearShot(0.001); }
    else if (to === 'dead') dead();
    else if (to === 'victory') victory();
  });
  G.on('boss:phaseStart', (d) => { if (G.state === 'fight') phaseCut(d); });
  G.on('player:grabbed', grabbed);

  return {
    update(dt, raw) {
      for (let i = timers.length - 1; i >= 0; i--) {
        const k = timers[i];
        if ((k.t -= dt) <= 0) { timers.splice(i, 1); k.fn(); }
      }
    },
    reset() { timers = []; },
  };
}
