// Renders the whole sound bank off the main thread while the title screen is already up.
import { SOUNDS, renderSound } from './synth.js';
import { LINES, renderLine } from './voice.js';

const send = (kind, name, v, ch) => postMessage({ kind, name, v, ch }, ch.map(c => c.buffer));

onmessage = e => {
  if (e.data === 'lines') { for (const id in LINES) send('line', id, 0, renderLine(id)); }
  else {
    const names = Object.keys(SOUNDS).filter(n => !SOUNDS[n].loop);
    // one take of everything first, then the variations: nothing in the game is ever silent for long
    for (const n of names) send('sound', n, 0, renderSound(n, 0));
    for (const n in SOUNDS) if (SOUNDS[n].loop) send('sound', n, 0, renderSound(n, 0));
    for (const n of names) for (let v = 1; v < SOUNDS[n].n; v++) send('sound', n, v, renderSound(n, v));
  }
  postMessage({ kind: 'done' });
};
