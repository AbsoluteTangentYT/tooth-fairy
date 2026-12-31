// She has had enough of quick cuts and puts the shaft between herself and him. A light blow is turned and throws him
// back, the second one is answered; a heavy one goes straight through; and behind her there is no shaft at all.
import { CLIPS } from './clips.js';

const UP = 0.14, DOWN = 1.2, SIDE = 1.25;        // seconds of the clip that count, and how far round her front it reaches

export function createWard(game, boss, anim, { set, stagger, toNeutral, start }) {
  const emit = (d) => game.events.emit('boss:ward', d);
  let t = 0, rest = 6, turned = 0;

  // is it worth it: he stands in front of her, close, and has been at it for a while
  const ready = (greedy, d) => rest <= 0 && greedy > 1.7 && d < 5 && !!CLIPS.ward;

  function raise() {
    t = turned = 0; rest = 13;
    boss.attack = null;
    set('ward');
    anim.play('ward', { blend: 0.1 });
    emit({ pos: boss.pos.clone(), up: true });
  }

  function update(dt) {
    t += dt;
    if (turned > 1 && t > 0.12) return start('backhand', { quick: true });
    if (anim.done || t >= CLIPS.ward.dur) toNeutral(0.25);
  }

  // What a blow of his comes to. null = it lands as if there was no shaft.
  function meet(hit) {
    if (boss.state !== 'ward' || t < UP || t > DOWN || /^(tooth|maw|riposte)$/.test(hit.kind)) return null;
    const p = game.player.pos, to = Math.atan2(p.x - boss.pos.x, p.z - boss.pos.z) - boss.yaw;
    if (Math.abs(Math.atan2(Math.sin(to), Math.cos(to))) > SIDE) return null;
    const pos = hit.pos.clone();
    if (hit.kind !== 'light') {
      hit.stance = (hit.stance || 0) + 18;
      stagger('recoil');
      emit({ pos, broken: true });
      return null;
    }
    turned++;
    if (turned > 1) t = 0;
    game.fx?.burst?.('sparks', pos, { dir: hit.dir, power: 1.1 });
    game.hitstop?.(0.07);
    game.shake?.(0.2, 0.18);
    anim.flinch(hit.dir.x, hit.dir.z, 0.3);
    emit({ pos, turned: true, dir: hit.dir.clone().negate() });
    return 'immune';
  }

  return { ready, raise, update, meet, tick: (dt) => { rest -= dt; }, reset() { rest = 6; t = turned = 0; } };
}
