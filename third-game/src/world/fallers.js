// In the second half the jaw above them is rotten to the root. When she roars or comes down hard, one of its teeth lets go:
// a ring on the linen says where, and it does not care who stands there.
import * as THREE from 'three';

const WARN = 1.7, REACH = 2.5, MOST = 7;

export function createFallers(game, terrain, props, maw, feathers) {
  const RESTLESS = ['phase', 'beaten', 'paid', 'death', 'kneel', 'gag', 'hold', 'triumph', 'dormant', 'title'], BUSY = ['scream', 'rain', 'extract', 'divechain', 'rootcanal'];
  const spot = new THREE.Vector3();
  let asked = 0, rest = 7, n = 0, live = null;
  const on = (name, wait) => game.events?.on?.(name, () => { if (game.boss?.phase === 2) asked = Math.max(asked, wait); });
  on('boss:scream', 5); on('boss:crash', 4); on('boss:land', 4); on('player:clash', 3);

  // never while she fills the floor herself, never on a man who is down
  const calm = () => {
    const b = game.boss, p = game.player;
    return game.state === 'fight' && !game.rehearse && b?.alive && b.phase === 2 && maw.amount > .99 && !b.hazards?.busy && !RESTLESS.includes(b.state) && !BUSY.includes(b.attack?.name || b.attack)
      && p?.alive && !['held', 'execute', 'knock', 'hurt', 'guardBreak'].includes(p.move);
  };
  const over = () => !game.boss?.alive || ['beaten', 'paid', 'death'].includes(game.boss.state);      // she has lost: what is still in the air hurts nobody
  function land() {
    const { at, id } = live, b = game.boss, p = game.player, pos = at.clone().setY(at.y + 1.6); let hit = null; const quiet = over();
    if (!quiet && p?.alive && game.combat?.bossCircle({ id, name: 'jaw', pos: at, r: REACH, height: 3, damage: 20, kind: 'slam', unblockable: true, parryable: false })) hit = 'him';
    const dx = b.pos.x - at.x, dz = b.pos.z - at.z, d = Math.hypot(dx, dz);
    if (!quiet && d < REACH + 1.1 && b.pos.y - at.y < 4.5) {
      const ans = b.takeHit({ from: 'player', part: 'head', damage: 60, stance: 45, pos: b.pos.clone().setY(b.pos.y + 3.4), dir: new THREE.Vector3(dx / (d || 1), 0, dz / (d || 1)), kind: 'maw', move: 'maw', id });
      if (ans && ans !== 'immune') { hit = hit ? 'both' : 'her'; game.hitstop?.(.12); }
    }
    terrain.ripple(at.x, at.z, .7); terrain.press(at.x, at.z, 3, 1); if (!quiet) terrain.rot(at.x, at.z, 3.4, 1); feathers.gust(at.x, at.z, 3);
    if (!quiet) props.shatter(at.x, at.z, 2.6, 16, .9); game.fx?.burst?.('land', at, { power: 1.6 }); game.fx?.burst?.('toothChips', pos, { power: 1.4 }); game.shake?.(.5, .4);
    game.events.emit('maw:land', { pos, hit });
  }
  return {
    update(dt) {
      asked -= dt; rest -= dt;
      if (live) {
        live.t += dt; if (live.t >= WARN && !live.down) { live.down = true; land(); }
        if (live.t >= WARN + .7 && !live.broke) { live.broke = true; if (!over()) props.shatter(live.at.x, live.at.z, 3.4, 18, .95); game.fx?.burst?.('dust', live.at, { power: 1.6 }); }
        if (live.t > WARN + 2.4) live = null;
        return;
      }
      if (n >= MOST || rest > 0 || (asked <= 0 && rest > -9) || !calm()) return;
      const p = game.player.pos, l = Math.hypot(p.x, p.z), k = l > 20 ? 20 / l : 1; spot.set(p.x * k, 0, p.z * k); spot.y = terrain.height(spot.x, spot.z);
      const from = maw.drop(spot, WARN); if (!from) return;
      live = { t: 0, down: false, at: spot.clone(), id: 'maw' + ++n }; rest = 11 - n * .5; asked = 0;
      game.fx?.telegraph?.(live.at, REACH, WARN, 0xff3b45); game.fx?.burst?.('toothChips', from, { power: 1.6 });
      game.events.emit('maw:loose', { pos: from, at: live.at, time: WARN });
    },
    force() { rest = -99; asked = 9; },
    reset() { asked = 0; rest = 7; n = 0; live = null; },
  };
}
