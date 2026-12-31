// The page after a death: one line from dusk to morning, and a tooth where each try of tonight ended.
import { el } from './hud.js';
import { paintTooth } from './toothart.js';

const KEEP = 14;

export function createNightline(root) {
  const box = el('div', 'night', root, '<i class="rail"></i><i class="reach"></i><i class="moon"></i><i class="sun"></i><i class="half"></i><small></small>');
  const reach = box.querySelector('.reach'), words = box.querySelector('small');
  let ends = [], marks = [];

  return {
    // left: how much of her is left, 1 to 0
    add(left) {
      const now = Math.max(0, Math.min(1, 1 - left)), best = Math.max(0, ...ends), first = !ends.length;
      ends.push(now);
      ends = ends.slice(-KEEP);
      for (const m of marks) m.remove();
      marks = ends.map((u, i) => {
        const age = ends.length - 1 - i;             // the older ones have gone bad
        const m = paintTooth('incisor', 20, 27, i % 2 === 1, { rot: age > 2 ? 1 : 0 }, 2, 4);
        m.className = age ? 'then' : 'now';
        m.style.left = u * 100 + '%';
        box.append(m);
        return m;
      });
      reach.style.transform = `scaleX(${Math.max(best, now).toFixed(3)})`;
      const beside = Math.max(best, now);              // to the right of the last mark, or beyond the sun
      words.style.left = beside > .7 ? '107%' : beside * 100 + 3.4 + '%';
      words.textContent = first ? '' : now > best + .004 ? 'Further than ever' : best - now < .06 ? 'So close to your best' : '';
    },
    clear() { ends = []; },
  };
}
