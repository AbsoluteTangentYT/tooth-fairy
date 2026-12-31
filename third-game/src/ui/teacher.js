// Tells you a rule at the moment it matters, once. What you have already done yourself it never mentions.
const STORE = 'milkteeth.knows';

const LESSONS = {
  attack: ['{light} to cut, {heavy} to cut deeper', 'Hold {heavy} to put more into it'],
  dodge: ['{dodge} to roll through her blade', 'Towards her is often better than away'],
  parry: ['{guard} just as her blow lands turns it', 'White glint: you can. Red glint: do not even try'],
  teeth: ['She knocked a tooth out of you. Walk over it, it goes back in', 'But soon. Left lying there it goes bad'],
  volley: ['{guard} as the tooth arrives, and it flies back to her', 'She may insist. So may you'],
  rot: ['That one has gone bad. Cut it at her with {light}', 'Or put it back in and throw it, {bait}. She will be sorry she caught it'],
  held: ['Hammer any button to get out of her hand', 'Or keep still, and bite as her fingers come'],
  ward: ['She guards against quick cuts. {heavy} goes through', 'Or go round her'],
  dug: ['Graves that have gone bad have teeth in them', 'Bad ones. Cut one at her while her mouth is open'],
  coin: ['She always pays. That coin is yours', 'Walk over it'],
  spend: ['{coin} puts the coin on your blade', 'Paid in Full. It takes a moment, choose it well'],
  bait: ['{bait} throws her one of your teeth. She can not resist', 'Hit her while she kneels and she drops all she took'],
  execute: ['She is down. Go to her and press {light}', ''],
  slide: ['Run with {sprint}, then {dodge}: he slides under her blade, and under her', ''],
  lock: ['{lock} keeps your eyes on her', ''],
};

// What is said about a thing is only said while the thing is there.
const lying = (game, kind, bad) => (game.teeth?.list || []).some((it) => it.kind === kind && !!it.rotten === bad);
const WHILE = {
  teeth: (game) => lying(game, 'tooth', false),
  rot: (game) => lying(game, 'tooth', true),
  coin: (game) => lying(game, 'coin', false),
  spend: (game) => game.player.coins > 0,
  execute: (game) => game.boss.executable,
};
const ENDING = ['beaten', 'paid', 'death'];           // nothing left to learn

export function createTeacher(game, hud) {
  let known;
  try { known = new Set(JSON.parse(localStorage.getItem(STORE) || '[]')); } catch { known = new Set(); }
  const queue = [];
  let t = 0, last = 0, cuts = 0;

  function learn(id) {
    if (known.has(id)) return;
    known.add(id);
    const i = queue.indexOf(id);
    if (i >= 0) queue.splice(i, 1);
    try { localStorage.setItem(STORE, JSON.stringify([...known])); } catch { /* it will be said again next time */ }
  }
  function teach(id, now = false) {
    if (known.has(id) || queue.includes(id) || !game.settings?.showHints) return;
    now ? queue.unshift(id) : queue.push(id);
  }

  const on = (n, fn) => game.events.on(n, fn);
  on('player:attack', () => { if (++cuts > 3) learn('attack'); });
  on('player:roll', ({ kind } = {}) => { if (t > 4) learn('dodge'); if (kind === 'slide') learn('slide'); });
  on('player:parry', () => learn('parry'));
  on('tooth:drop', () => teach('teeth', true));
  on('tooth:pickup', () => learn('teeth'));
  on('tooth:rot', () => teach('rot', true));
  on('boss:gag', () => { learn('rot'); learn('bait'); });
  on('tooth:splat', () => learn('rot'));
  on('spit:shot', () => teach('volley', true));
  on('spit:back', () => learn('volley'));
  on('tooth:dug', ({ rotten, own }) => { if (rotten && !own) teach('dug', true); });
  on('tooth:stolen', () => teach('coin', true));
  on('coin:pickup', () => { learn('coin'); teach('spend', true); });
  on('coin:spend', () => learn('spend'));
  on('player:bait', () => learn('bait'));
  // in her fist there is no time to wait for a turn
  on('boss:grab', () => { if (!known.has('held') && game.settings?.showHints) { hud.hint(LESSONS.held[0], 2.4, LESSONS.held[1]); last = 3; } });
  on('player:bite', () => learn('held'));
  on('boss:ward', ({ turned, broken }) => { if (broken) learn('ward'); else if (turned) teach('ward', true); });
  on('player:lock', () => learn('lock'));
  on('player:riposte', () => learn('execute'));
  on('boss:stagger', () => teach('execute', true));
  on('fight:start', () => { t = 0; last = 0; });

  return {
    reset() { queue.length = 0; t = 0; last = 0; },
    update(dt) {
      if (game.state !== 'fight' || game.paused || ENDING.includes(game.boss?.state)) return;
      const before = t;
      t += dt;
      const past = (s) => before < s && t >= s;
      if (past(.8)) teach('attack');
      if (past(9)) teach('dodge');
      if (past(20)) teach('parry');
      if (past(48)) teach('bait');
      if (past(80)) teach('slide');
      last -= dt;
      if (queue.length && last <= 0 && !hud.hinting) {
        const id = queue.shift();
        if (WHILE[id] && !WHILE[id](game)) return;
        hud.hint(LESSONS[id][0], 6.2, LESSONS[id][1]);
        last = 8;
        // the rules of a moment are said once, the buttons until they were used
        if (!['attack', 'dodge', 'parry', 'spend', 'bait', 'slide'].includes(id)) learn(id);
      }
    },
  };
}
