// What they carve on his stone: how he really died. First the blow that has a story of its own, then what he was doing when it came.
const NIGHTS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth'];

const BLOWS = {
  coinfan: [['TRUSTED', 'HER COINS'], ['TOOK', 'THE MONEY']],
  extract: [['OPENED', 'WIDE'], ['HELD', 'STILL FOR HER']],
  scream: [['HEARD HER', 'OUT']],
  jaw: [['A TOOTH', 'FOR A TOOTH'], ['LOOKED UP', 'TOO LATE']],
  rain: [['STOOD IN', 'THE RAIN'], ['LOOKED UP', 'TOO LATE']],
  rootcanal: [['ROOT', 'CANAL']],
  dive: [['LOST SIGHT', 'OF HER'], ['LOOKED UP', 'TOO LATE']],
  divechain: [['LOOKED UP', 'ONLY ONCE']],
  bite: [['KISSED', 'GOODNIGHT'], ['CAME', 'TOO CLOSE']],
  bite3: [['KISSED', 'GOODNIGHT'], ['CAME', 'TOO CLOSE']],
};
const DEEDS = {
  attack: [['ONE CUT', 'TOO MANY'], ['GREEDY', 'TO THE LAST']],
  heavyCharge: [['WAITED FOR', 'A BIG ONE'], ['ONE CUT', 'TOO MANY']],
  coin: [['PAID', 'IN FULL'], ['BAD', 'INVESTMENT']],
  bait: [['THREW IT', 'TOO LATE']],
  dodge: [['ROLLED', 'TOO SOON'], ['ROLLED', 'INTO IT'], ['WRONG', 'SIDE OF BED']],
  backstep: [['ONE STEP', 'SHORT'], ['BACKED', 'INTO IT']],
  parry: [['PARRIED', 'TOO SOON'], ['ALMOST', 'HAD IT']],
  guard: [['HID BEHIND', 'HIS SWORD'], ['GUARDED', 'TOO LONG']],
  guardBreak: [['GUARDED', 'TOO LONG'], ['OUT OF', 'BREATH']],
  sprint: [['RAN', 'STRAIGHT IN'], ['NO RUNNING', 'IN BED']],
  away: [['TURNED', 'HIS BACK'], ['RAN AWAY', 'NOT FAR']],
  down: [['STAYED', 'DOWN'], ['FIVE MORE', 'MINUTES']],
  walk: [['WALKED', 'INTO IT'], ['SLEEP', 'WALKER']],
  idle: [['STOOD', 'STILL'], ['NODDED', 'OFF']],
};

// a note of the moment the blow came, taken before he falls
export function deed(player, boss) {
  const m = player?.move || '', s = player?.state;
  if (DEEDS[m]) return m;
  if (m === 'guardHit') return 'guard';
  if (m === 'hurt' || m === 'knock' || m === 'held') return 'down';
  if (m && m !== 'sour' && m !== 'grab' && m !== 'parryHit') return 'attack';
  if (s !== 'sprint' && s !== 'move') return 'idle';
  const dx = (boss?.pos?.x || 0) - player.pos.x, dz = (boss?.pos?.z || 0) - player.pos.z, l = Math.hypot(dx, dz) || 1;
  if ((Math.sin(player.yaw) * dx + Math.cos(player.yaw) * dz) / l < -.3) return 'away';
  return s === 'sprint' ? 'sprint' : 'walk';
}

const said = new Map();
export function epitaph({ deed: what, name, left, deaths, again }) {
  const line = list => { const n = said.get(list) || 0; said.set(list, n + 1); return list[n % list.length]; };
  let text;
  if (left < .10) text = ['SO', 'CLOSE'];
  else if (again > 2 && again % 3 === 0) text = ['THE SAME', 'AGAIN'];
  else if (BLOWS[name] && (what !== 'attack' || name === 'extract')) text = line(BLOWS[name]);
  else text = line(DEEDS[what] || DEEDS.idle);
  return [...text, deaths <= 12 ? `the ${NIGHTS[deaths - 1] || 'first'} night` : `night no. ${deaths}`];
}

// and the stone that remembers how the last fight ended
export const ending = (paid, n) => [...(paid ? ['BOUGHT', 'A NIGHT'] : ['HERE SHE', 'BROKE']), `the ${NIGHTS[Math.min(n, NIGHTS.length) - 1]} morning`];
