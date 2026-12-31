// The moment, stopped, and you may walk around in it. Nothing moves but the eye.
import * as THREE from 'three';
import { el } from './hud.js';

const SPEED = 5, FAST = 13;

export function createLookout(game, root) {
  const foot = el('div', 'foot', root), input = game.input, cam = game.camera;
  const was = { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), fov: 55 };
  const vel = new THREE.Vector3(), v = new THREE.Vector3(), turn = new THREE.Euler(0, 0, 0, 'YXZ');
  let yaw = 0, pitch = 0, fov = 55, zoom = 0, told = 0, inside = false;

  const words = () => {
    foot.innerHTML = [[input.glyph('move'), 'Walk'], [input.glyph('look'), 'Look'], [input.device === 'pad' ? input.padGlyph(10) : input.glyph('sprint'), 'Faster'], [input.glyph('light') + input.glyph('guard'), 'Closer, wider'],
      [input.device === 'pad' ? input.padGlyph(1) : input.keyGlyph('Escape'), 'Back']].map(([g, w]) => `<span>${g} ${w}</span>`).join('');
  };
  game.events.on('device', () => { if (inside) words(); });

  return {
    enter() {
      inside = true;
      was.pos.copy(cam.position); was.quat.copy(cam.quaternion); was.fov = fov = cam.fov;
      turn.setFromQuaternion(cam.quaternion);
      yaw = turn.y; pitch = turn.x; zoom = 0; told = 0;
      vel.set(0, 0, 0);
      words();
      foot.classList.add('on');
    },
    leave() {
      if (!inside) return;
      inside = false;
      cam.position.copy(was.pos); cam.quaternion.copy(was.quat); cam.fov = was.fov;
      cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    },
    update(dt) {
      const m = input.move, l = input.look, tele = fov / 55;
      yaw -= l.x * tele; pitch = Math.max(-1.45, Math.min(1.45, pitch - l.y * tele));
      cam.quaternion.setFromEuler(turn.set(pitch, yaw, 0));
      v.set(m.x, 0, -m.y).applyQuaternion(cam.quaternion).multiplyScalar(input.held('sprint') ? FAST : SPEED);
      vel.lerp(v, 1 - Math.exp(-8 * dt));
      const p = cam.position.addScaledVector(vel, dt);
      // inside the bed, above the linen
      const R = (Number.isFinite(game.world?.cameraRadius) ? game.world.cameraRadius : 25) - .3, d = Math.hypot(p.x, p.z);
      if (d > R) { p.x *= R / d; p.z *= R / d; }
      p.y = Math.max((game.world?.heightAt?.(p.x, p.z) ?? 0) + .25, Math.min(14, p.y));
      zoom += ((input.held('light') ? -1 : 0) + (input.held('guard') ? 1 : 0) - zoom) * (1 - Math.exp(-9 * dt));
      fov = Math.max(14, Math.min(85, fov * Math.exp(zoom * dt)));
      if (Math.abs(cam.fov - fov) > .001) { cam.fov = fov; cam.updateProjectionMatrix(); }
      cam.updateMatrixWorld();
      told += dt;
      foot.classList.toggle('on', told < 5);          // then there is only the picture
    },
  };
}
