// Practice: one blow of hers, again and again, until you know it. She counts how often you got away with it.
import { ATTACKS } from '../boss/attacks.js';

const TIMES = ['', 'once', 'twice', 'three times', 'four times', 'five times', 'six times', 'seven times', 'eight times', 'nine times', 'ten times'];
const times = (n) => TIMES[n] || `${n} times`;
const KNOWN = 5;

export function createDrill(game, hud, why) {
  const all = Object.entries(ATTACKS).map(([name, a]) => ({ name, title: a.title, tip: a.tip, phase: a.weight[0] ? 1 : 2, w: a.weight[0] + a.weight[1] })).filter((b) => b.w);
  const columns = [1, 2].map((p) => all.filter((b) => b.phase === p)), blows = columns.flat();
  let one = null, begun = false, hurt = false, row = 0;

  const tag = () => hud.practice(!one ? 'You can not fall asleep'
    : row >= KNOWN ? `${one.title}, ${times(row)} running. You know this one`
      : row ? `${one.title}, got past it ${times(row)} running`
        : hurt && why.short ? `${one.title}. ${why.short}` : `${one.title}, until you know it`);
  // the strings that belong to a blow count for it: a bite is three bites
  const killed = (b) => Object.entries(game.memory?.killedBy || {}).reduce((n, [k, v]) => n + (k.replace(/\d+$/, '') === b.name ? v : 0), 0);

  game.events.on('boss:attack', ({ name }) => {
    if (!one || name !== one.name) return;
    if (begun) row = hurt ? 0 : row + 1;
    begun = true;
    if (!hurt) tag();
    hurt = false;
  });
  game.events.on('player:hurt', () => { hurt = true; row = 0; if (one) tag(); });

  return {
    blows,
    // where it stands on the page, and the one beside it
    place(b) { const c = columns.findIndex((l) => l.includes(b)); return `${columns[c].indexOf(b) + 1} / ${c + 1}`; },
    beside(i) {
      const c = columns.findIndex((l) => l.includes(blows[i])), other = columns[1 - c];
      return blows.indexOf(other[Math.min(columns[c].indexOf(blows[i]), other.length - 1)]);
    },
    fell: (b) => killed(b) ? times(killed(b)) : '',
    note: (b) => b.tip + (killed(b) ? ` It has put you to sleep ${times(killed(b))}.` : ''),
    pick(b) {
      one = b || null;
      game.rehearse = one ? one.name : null;
      begun = hurt = false; row = 0;
      tag();
    },
    // she does not tire of it, and keeps her wings for it
    update() {
      const b = game.boss;
      if (!one || !game.practice || game.state !== 'fight' || !b?.alive) return;
      b.hp = Math.max(b.hp, b.maxHp * (b.phase === 2 ? .42 : .92));
      if (/^dive/.test(one.name)) for (const s of ['L', 'R']) if (b.wings[s] > 0) b.wings[s] = b.wingHp;
    },
  };
}
