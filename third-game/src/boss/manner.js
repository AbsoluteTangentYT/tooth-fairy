// What she lets you see of what goes on in her head: where she looks, and the small things her free hand does
// about it. Nothing here changes what she decides (boss.js); it is there so that you can tell.
import { clamp } from '../core/math.js';

// something about your play caught her eye -> what she does about it in her next quiet moment
const ANSWER = {
  rolls: 'wag', parries: 'wag', side: 'wag', baits: 'wag', greedy: 'wag', behind: 'wag', guard: 'wag',
  far: 'beckon', spoiled: 'shoo', robbed: 'fist', snatched: 'fist',
};

export function createManner(game, boss, anim) {
  let want = null, until = 0, laughRest = 0, wagRest = 0, foulRest = 0, acheRest = 5;
  let glance = 0, next = 2, scan = 0, w = 0;
  let fresh = null, foul = null, on = null;
  const at = { x: 0, y: 0, z: 0 };
  const now = () => game.time || 0;
  const ask = (name, wait = 4) => { want = name; until = now() + wait; };

  game.events.on('boss:notice', ({ habit }) => {
    const a = ANSWER[habit];
    if (!a || (a === 'wag' && wagRest > 0)) return;
    ask(a);
    if (a === 'wag') wagRest = 6;
  });
  // it amuses her when you are hurt. Later there is no hand in front of it any more
  game.events.on('player:hurt', () => {
    if (laughRest > 0 || !game.player?.alive) return;
    laughRest = 9;
    ask(boss.phase === 2 ? 'chatter' : 'giggle', 2.5);
  });
  game.events.on('tooth:splat', () => ask('wipe', 0.8));
  game.events.on('player:under', () => ask('hem', 0.8));
  // all those bad teeth: from a third of the way down they hurt by themselves, and a blow to the head wakes them up
  game.events.on('boss:hit', ({ part }) => { if (part === 'head' && sore() && acheRest < 8) acheRest = Math.min(acheRest, 0.2); });
  const sore = () => (game.rot?.her ?? 0) > 0.35;
  // the two blows that go in and come out again
  game.events.on('boss:hit', ({ hit }) => { if (hit?.move === 'answer' || hit?.move === 'execute') anim.pierce(String(hit.id).endsWith('b')); });

  // the nearest tooth she would like, and the nearest one she can smell
  function sniffAround() {
    fresh = foul = null;
    let a = 13 * 13, b = 4.2 * 4.2;
    for (const it of game.teeth?.list ?? []) {
      if (it.kind !== 'tooth' || it.fly || it.shot || it.state !== 'ground') continue;
      const d = (it.pos.x - boss.pos.x) ** 2 + (it.pos.z - boss.pos.z) ** 2;
      if (it.rotten) { if (d < b) { b = d; foul = it; } } else if (d < a) { a = d; fresh = it; }
    }
  }

  // look: the point she would look at anyway. It is moved towards what she cannot help looking at.
  function update(dt, look, prey) {
    laughRest -= dt; wagRest -= dt; foulRest -= dt; acheRest -= dt;
    const quiet = boss.state === 'neutral' && !anim.clip && game.state === 'fight';
    if ((scan -= dt) <= 0) { scan = 0.2; sniffAround(); }

    if (want) {
      if (now() > until) want = null;
      else if (quiet && anim.gesture(want)) { game.events.emit('boss:gesture', { name: want, pos: boss.pos }); want = null; }
    }

    if (quiet && !want && acheRest <= 0 && sore()) { ask('ache', 0.5); acheRest = 11 + Math.random() * 6; }

    let mark = null;
    if (prey && (boss.state === 'seek' || boss.state === 'collect')) mark = prey;      // you can see where she is going
    else if (quiet) {
      if (glance > 0) { glance -= dt; mark = on; }
      else if ((next -= dt) <= 0) {
        next = 1.1 + Math.random() * 1.3;
        if (foul && foulRest <= 0) { foulRest = 12; on = foul; glance = 1.1; ask('shoo', 0.3); }
        else if (fresh) { on = fresh; glance = 0.65; if (Math.random() < 0.6) ask('itch', 0.3); }
      }
    } else glance = 0;
    if (mark && (mark.state === 'gone' || mark.fly)) mark = null;
    if (mark) { at.x = mark.pos.x; at.y = mark.pos.y; at.z = mark.pos.z; }
    w = clamp(w + (mark ? dt : -dt) * 6, 0, 1);
    const k = w * w * (3 - 2 * w);
    if (k > 0) { look.x += (at.x - look.x) * k; look.y += (at.y - look.y) * k; look.z += (at.z - look.z) * k; }
  }

  function reset() { want = fresh = foul = on = null; glance = w = 0; next = 2; laughRest = 4; wagRest = foulRest = 0; acheRest = 5; }

  return { update, reset, ask };
}
