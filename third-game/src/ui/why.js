// Why it hit him: what he was doing at that moment, in one line. The page he falls asleep on says it, and so does practice.
const ROLL_COST = 16;

const WHY = {
  held: ['She had you by then', 'Her fingers are soft. Bite'],
  red: ['You tried to turn it', 'What glints red has to be rolled'],
  back: ['It came from behind you', 'A guard has one side'],
  broke: ['Your guard gave way', 'Blocking costs breath, turning gives it back'],
  spent: ['You had no breath left to roll with', 'Leave her alone for a second'],
  tooth: ['You went for the tooth', 'She knew you would'],
  bait: ['You were throwing a tooth', 'From further away, next time'],
  charge: ['You were still winding up', 'Let it go sooner'],
  greedy: ['You were still swinging', 'One cut less'],
  soon: ['You rolled too soon', 'Watch the blade, not her'],
  still: ['You stood and watched', 'Anything is better than nothing'],
};

export function createWhy(game) {
  let clock = 0, rolled = -9, broke = -9, stood = 0, last = null;
  const often = {};
  const on = (name, f) => game.events.on(name, f);

  on('player:roll', () => { rolled = clock; });
  on('player:guardbreak', () => { broke = clock; });
  on('player:hurt', ({ hit }) => { last = read(game.player, hit || {}); });
  on('player:death', () => { if (last) often[last] = (often[last] || 0) + 1; });
  on('fight:start', () => { last = null; stood = 0; rolled = broke = -9; });

  function read(p, hit) {
    if (p.state === 'held') return 'held';
    if (p.guarding) return hit.unblockable ? 'red' : 'back';
    if (clock - broke < 1.6) return 'broke';
    if (p.state === 'bait') return 'bait';
    if (p.stamina < ROLL_COST) return 'spent';
    if (p.state === 'charge') return 'charge';
    if (p.attacking) return 'greedy';
    if (clock - rolled < .85) return 'soon';
    const t = game.teeth?.nearest(p.pos, { max: 1.7 });
    if (t && !t.bait) return 'tooth';
    return stood > .9 ? 'still' : null;
  }

  return {
    // the last blow that landed; '' when there is nothing to say about it
    get short() { return last ? WHY[last][0] : ''; },
    get line() { return last ? `${WHY[last][0]}${often[last] > 1 ? ', again' : ''}. ${WHY[last][1]}.` : ''; },
    update(dt) {
      if (game.paused || game.state !== 'fight') return;
      clock += dt;
      stood = game.player.state === 'idle' ? stood + dt : 0;
    },
  };
}
