// The night goes bad. One number for the world, one for her, one for the morning that washes it off again.
// Everything that can rot reads it here, so that it is the same illness everywhere:
//   game.rot.level  the world, 0 clean .. 1 as bad as it gets: follows the health she has lost
//   game.rot.her    the fairy: the same, and every tooth she took, and a jump with each blow she takes
//   game.rot.wash   the morning, 0 all night, runs to 1 once she is gone (level and her fall with it)
//   game.rot.night  the world as it was before the morning touched it, for those who wash from one side to the other
//   game.rot.time   seconds a tooth may lie on the linen before it is bad: fewer late in the night, and after every morning he has seen
import { clamp, smooth } from '../core/math.js';
import { rotFrame } from '../core/rot.js';

const STAGES = [0.12, 0.3, 0.48, 0.66, 0.85];
const WASH = 6;                                // seconds
const FEEDS = {                                // what makes her worse, apart from her wounds
  'tooth:stolen': (d) => (d?.rotten ? 0.09 : 0.03),
  'player:parry': () => 0.01,
  'boss:stagger': () => 0.03,
  'boss:wingbreak': () => 0.05,
  'boss:gag': () => 0.06,
  'tooth:splat': () => 0.06,
};

export function createRot(game) {
  const full = () => 7.5 - 0.6 * (game.night - 1);
  let night = 0, sick = 0, fed = 0, stage = 0, washT = -1, fresh = true;

  const rot = {
    level: 0, her: 0, wash: 0, night: 0, time: 7.5,
    valueOf() { return rot.level; },

    update(dt) {
      if (game.state === 'title' || game.state === 'intro' || game.state === 'loading') { night = sick = 0; }
      if (game.state === 'fight') {
        const lost = 1 - game.bossLeft();
        // she may heal, the rot does not
        const to = Math.max(night, lost), her = Math.max(sick, clamp(lost * 0.9 + Math.min(fed, 0.35), 0, 1));
        if (fresh) { night = to; sick = her; fresh = false; stage = STAGES.filter((s) => night >= s).length; }
        night += (to - night) * (1 - Math.exp(-dt * 1.1));
        sick += (her - sick) * (1 - Math.exp(-dt * 5));
        while (stage < STAGES.length && night >= STAGES[stage]) {
          stage++;
          game.events.emit('rot:stage', { stage, pos: game.boss.pos.clone() });
        }
      }
      if (washT >= 0) { washT += dt; rot.wash = smooth(washT / WASH); }
      rot.night = night;
      rot.level = night * (1 - rot.wash);
      rot.her = sick * (1 - smooth(rot.wash * 1.6));
      rot.time = full() - 2.6 * night;
      rotFrame(night, rot.wash);
    },

    reset() {
      night = sick = fed = stage = 0;
      washT = -1;
      fresh = true;
      rot.level = rot.her = rot.wash = rot.night = 0;
      rot.time = full();
      rotFrame(0, 0);
    },
  };

  for (const n in FEEDS) game.events.on(n, (d) => { if (game.state === 'fight') fed += FEEDS[n](d); });
  game.events.on('boss:death', ({ pos }) => { washT = 0; game.events.emit('rot:wash', { pos }); });
  return rot;
}
