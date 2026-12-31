// What became of every tooth that left the knight's mouth tonight. The page after a death and the bill in the morning read it.
import { paintTooth, paintCoin } from './toothart.js';

const ICON = {
  back: ['incisor', { mended: true }], bad: ['lateral', { mended: true, rot: 1 }], left: ['incisor', {}], rot: ['incisor', { rot: 1 }],
  fed: ['canine', {}], fedbad: ['canine', { rot: 1 }], shot: ['molar1', { rot: 1 }],
};
// in the order they are told: key, on the page after a death (for one, for more), on the bill
const TELL = [
  ['back', 'fetched in time', '', 'Fetched in time'],
  ['bad', 'put back bad', '', 'Put back bad'],
  ['rot', 'left to rot', '', 'Left to rot'],
  ['left', 'still lying there', '', 'Still lying there'],
  ['shot', 'cut at her', '', 'Bad ones, cut at her'],
  ['fed', 'thrown to her', '', 'Thrown to her'],
  ['fedbad', 'a bad one, thrown to her', 'bad ones, thrown to her', 'Bad ones, thrown to her'],
  ['hers', 'taken, and paid for', '', 'Taken, and paid for'],
  ['home', 'came home', '', 'Came home with the light'],
];

export function createLedger(game) {
  let all = [], byId = new Map();

  function see(it) {
    let e = byId.get(it.id);
    if (!e) {
      // what she drops again is one of those she had taken
      e = it.whole && all.findLast((x) => x.end === 'hers' || x.end === 'fed');
      if (!e) all.push(e = { end: '' });
      byId.set(it.id, e);
    }
    if (it.shot) e.end = 'shot';
    else if (it.fly?.who === 'player') e.end = it.rotten ? 'bad' : 'back';
    else if (it.bait) e.end = it.rotten ? 'fedbad' : 'fed';
    else if (it.fly) e.end = 'hers';
    else e.end = it.rotten ? 'rot' : 'left';
  }

  return {
    reset() { all = []; byId = new Map(); },
    update() {
      if (game.state !== 'fight') return;
      for (const it of game.teeth?.list || []) if (it.kind === 'tooth') see(it);
    },
    // only what happened: [{ key, n, say, bill }]
    groups() {
      return TELL.map(([key, one, more, bill]) => {
        const n = all.filter((e) => e.end === key).length;
        return { key, n, say: n > 1 && more || one, bill };
      }).filter((t) => t.n);
    },
    // the morning brings back what still lies there
    home() { const e = all.find((x) => x.end === 'left') || all.find((x) => x.end === 'rot'); if (e) e.end = 'home'; else all.push({ end: 'home' }); },
    // that many little teeth in a row, at most ten
    icons(key, n, h) {
      const span = document.createElement('span');
      span.className = 'icons';
      for (let i = 0; i < Math.min(n, 10); i++) {
        const [shape, how] = ICON[key] || ICON.left;
        span.append(key === 'hers' ? paintCoin(h, 2) : paintTooth(shape, h * .74, h, i % 2 === 1, how, 2, 3));
      }
      return span;
    },
  };
}
