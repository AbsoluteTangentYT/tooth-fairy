// Every clip Odontia can play. One table drives her animation, her hitboxes, her sounds and the parry windows,
// so what you see is always what hits you.
//
// Times are seconds from the start of the clip. Angles are degrees around her: 0 = straight ahead,
// PLUS = her LEFT hand side (+x while she faces +z), MINUS = her RIGHT hand side (she holds the probe-scythe in the right hand).
// Distances are metres from her root. boss.js moves the root (lunge, hop, flight height); the model only poses the body.
//
// hits[].shape
//   arc    the scythe travels from angle `from` to `to` between t0 and t1; it bites between radius r0 and r1
//   line   a strip `len` long and `w` wide straight ahead
//   circle radius r, `fwd` metres ahead of her
// dmg is in teeth (the knight has 20). parry: can be deflected. grab / heavy: cannot (red glint).

export const MOVES = {
  // ---------- melee ----------
  sweepR: {
    dur: 1.75, hits: [{ t0: 0.80, t1: 0.98, shape: 'arc', from: -115, to: 105, r0: 0.6, r1: 6.0, dmg: 5, parry: true }],
    lunge: { t0: 0.62, t1: 0.95, dist: 2.2 }, track: 0.72,
    desc: 'Scythe drawn far back to her RIGHT at waist height, body coiled, holds a beat, then one wide flat sweep right to left at the height of a man\'s chest (~1.1 m). Ends wrapped to her left.',
  },
  sweepL: {
    dur: 1.55, hits: [{ t0: 0.58, t1: 0.76, shape: 'arc', from: 115, to: -105, r0: 0.6, r1: 6.0, dmg: 5, parry: true }],
    lunge: { t0: 0.40, t1: 0.72, dist: 2.0 }, track: 0.48,
    desc: 'Follow-up. Starts wrapped to her LEFT (end of sweepR), backhand sweep left to right.',
  },
  overhead: {
    dur: 2.35, hits: [
      { t0: 1.02, t1: 1.14, shape: 'line', len: 6.4, w: 1.5, dmg: 8, parry: true },
      { t0: 1.10, t1: 1.22, shape: 'circle', fwd: 5.0, r: 2.1, dmg: 4, parry: false, slam: true }],
    lunge: { t0: 0.80, t1: 1.04, dist: 2.0 }, track: 0.86, stuck: [1.2, 1.95],
    desc: 'Both hands lift the scythe high over her head, back arched, hold, then chop straight down: point buried in the floor 5 m ahead. It stays STUCK 1.2 to 1.95 while she tugs at it (your opening), then rips free.',
  },
  hook: {
    dur: 2.45, hits: [{ t0: 1.42, t1: 1.60, shape: 'arc', from: 95, to: -60, r0: 0.6, r1: 6.6, dmg: 6, parry: true, pull: 4.5 }],
    lunge: { t0: 1.25, t1: 1.55, dist: 1.5 }, track: 1.3,
    desc: 'The DELAYED one. Slowly reaches the scythe out to her LEFT, head tilting, freezes there (0.7 to 1.3, almost a smile), then rakes it back toward herself, hooking you in.',
  },
  thrust: {
    dur: 1.95, hits: [{ t0: 0.88, t1: 1.06, shape: 'line', len: 6.2, w: 1.2, dmg: 6, parry: true }],
    lunge: { t0: 0.80, t1: 1.10, dist: 7.5 }, track: 0.70,
    desc: 'Couches the scythe like a lance at her right hip, crouches, point aimed at you, then a gliding lunge with the arm fully extended straight ahead at ~1.1 m height.',
  },
  spin: {
    dur: 2.6, hits: [
      { t0: 0.95, t1: 1.27, shape: 'arc', from: -120, to: 240, r0: 0, r1: 5.6, dmg: 5, parry: true },
      { t0: 1.42, t1: 1.74, shape: 'arc', from: -120, to: 240, r0: 0, r1: 6.4, dmg: 5, parry: true }],
    lunge: { t0: 0.9, t1: 1.74, dist: 2.5 }, track: 0.8,
    desc: 'Winds her whole body tight to the right, gown twisting, then two full turns with the scythe held out flat (whole body yaws +360 during EACH hit window, counter-clockwise from above, same direction as sweepR). Ends dizzy-graceful, scythe trailing.',
  },
  swat: {
    dur: 1.15, hits: [{ t0: 0.44, t1: 0.58, shape: 'arc', from: 100, to: -50, r0: 0, r1: 3.1, dmg: 3, parry: true }],
    track: 0.40,
    desc: 'Quick contemptuous backhand with the PLIERS in her left hand, left to right, low and close. For people who hug her skirt.',
  },
  snatch: {
    dur: 2.3, hits: [{ t0: 1.05, t1: 1.28, shape: 'line', len: 3.9, w: 1.5, dmg: 0, grab: true, red: true }],
    lunge: { t0: 0.98, t1: 1.24, dist: 5.0 }, track: 0.84,
    desc: 'GRAB, cannot be parried (red glint on the pliers). Left arm pulls back, pliers open and clack twice (0.35, 0.6), then she lunges with the pliers stretched ahead at head height and snaps them shut.',
  },
  snatchHit: {
    dur: 2.9, takeAt: 1.75, releaseAt: 2.2,
    desc: 'She caught you. Lifts you in the pliers to her mask (hand ~3.2 m up, 1.6 m ahead) by 0.6, tilts her head, looks at your teeth, at 1.75 YANKS sideways (a tooth comes out), at 2.2 tosses you away forward and admires the tooth.',
  },
  flurry: {
    dur: 4.0, hits: [
      { t0: 0.72, t1: 0.86, shape: 'arc', from: -110, to: 95, r0: 0.6, r1: 5.8, dmg: 4, parry: true },
      { t0: 1.14, t1: 1.28, shape: 'arc', from: 110, to: -95, r0: 0.6, r1: 5.8, dmg: 4, parry: true },
      { t0: 1.56, t1: 1.70, shape: 'arc', from: -110, to: 95, r0: 0.6, r1: 5.8, dmg: 4, parry: true },
      { t0: 1.98, t1: 2.12, shape: 'arc', from: 110, to: -95, r0: 0.6, r1: 5.8, dmg: 4, parry: true },
      { t0: 2.86, t1: 2.98, shape: 'line', len: 6.4, w: 1.6, dmg: 8, parry: true },
      { t0: 2.94, t1: 3.06, shape: 'circle', fwd: 5.0, r: 2.3, dmg: 4, slam: true }],
    lunge: { t0: 0.6, t1: 2.9, dist: 8.5 }, track: 2.7, stuck: [3.05, 3.7],
    desc: 'Phase 2+. Four fast alternating sweeps advancing (R to L, L to R, R to L, L to R), then lifts overhead (2.2 to 2.85) and buries the point like `overhead`. Stuck until 3.7.',
  },

  // ---------- ranged / magic ----------
  coinFan: {
    dur: 1.7, cast: 0.82, track: 0.78, projectile: 'coin',
    desc: 'Pliers tucked away, left hand cups coins at her chest (0.2 to 0.6, glinting), then flings them outward underhand at 0.82. Coins are thrown from the left hand.',
  },
  gust: {
    dur: 1.95, cast: 1.0, track: 0.6, radius: 7.5,
    desc: 'Wings sweep fully back, she inhales and rises on her toes, at 1.0 both wings clap forward: a wall of dust. Scythe held low out of the way.',
  },
  floss: {
    dur: 2.7, cast: 0.55, cut: 1.65, track: 0.4,
    desc: 'Both arms rise slowly like a puppeteer, fingers spread, silver threads pull tight across the whole arena (0.55), she holds the tension trembling, at 1.65 she rips both arms down and apart: the threads cut.',
  },
  toothfall: {
    dur: 2.4, cast: 0.9, track: 0.4,
    desc: 'Lifts the scythe to the moon with one hand, wings wide, at 0.9 taps the butt of it hard on the floor. Molars begin to fall from the sky.',
  },
  dive: {
    dur: 4.0, hits: [{ t0: 2.45, t1: 2.57, shape: 'circle', fwd: 0, r: 3.3, dmg: 10, parry: false, slam: true, red: true }],
    rise: { t0: 0.35, t1: 1.0, h: 9.5 }, hover: [1.0, 2.15], fall: { t0: 2.15, t1: 2.45 }, ring: { t: 2.5, r: 11, speed: 8.5, dmg: 4 },
    stuck: [2.6, 3.6], track: 2.0,
    desc: 'Crouch 0 to 0.35, launches straight up on her wings (root y handled by boss.js), hovers over you 1.0 to 2.15 with the scythe held point DOWN under her in both hands, folds the wings and drops like a nail. Impact at 2.45, one knee down, point buried, struggling until 3.6.',
  },

  // ---------- movement / behaviour ----------
  backhop: { dur: 0.85, lunge: { t0: 0.08, t1: 0.6, dist: -6.5 }, track: 0.85, desc: 'One light wing-beat backwards, gown and feet trailing ahead of her, lands on her toes.' },
  sidestepL: { dur: 0.8, side: { t0: 0.06, t1: 0.55, dist: 5.0 }, track: 0.8, desc: 'Glides sharply to her LEFT with a flick of the wings.' },
  sidestepR: { dur: 0.8, side: { t0: 0.06, t1: 0.55, dist: -5.0 }, track: 0.8, desc: 'Glides sharply to her RIGHT with a flick of the wings.' },
  collect: { dur: 2.2, takeAt: 1.15, track: 0, desc: 'GREED. Folds down low, wings drooping, reaches the pliers (left hand) to the floor 1.6 m ahead, picks up a tooth at 1.15, lifts it to the moonlight to admire it. Guard completely open.' },
  taunt: { dur: 2.0, track: 2.0, desc: 'Clacks the pliers three times beside her mask, head tilting: say aah.' },

  // ---------- she is hurt ----------
  parried: { dur: 1.25, desc: 'Scythe bounces off to her right, she rocks back on her heels, wings flaring for balance.' },
  stagger: { dur: 4.6, kneelAt: 0.5, riseAt: 3.9, desc: 'Drops to one knee, scythe planted as a crutch, head hanging at ~1.7 m so that a man can reach it. Holds, shoulders heaving, until 3.9, then rises.' },
  critHit: { dur: 1.9, desc: 'From the kneel: head snaps back from the blow, whole body arches, porcelain flying, then she tears herself away and stands.' },
  greedHurt: { dur: 1.3, desc: 'Struck while collecting: snatches the hand back, drops the tooth, hunched, looks at you with hate.' },

  // ---------- story ----------
  intro: { dur: 7.0, land: 3.4, desc: 'She drifts down out of the moon (root y by boss.js: 14 m at 0, floor at 3.4), wings slow, scythe across her body, head bowed. Lands on her toes at 3.4, straightens to full height, 4.6 opens her wings, 5.4 points the pliers at you.' },
  phase2: { dur: 5.0, burst: 2.6, desc: 'Drops to a knee, clutches the mask, moonlight pours out of the cracks (0 to 2.4), at 2.6 throws head and arms back in a scream: wings tear open to twice their size, everything on the floor is blown back. Then she hangs in the air a moment and settles.' },
  phase3: { dur: 4.6, burst: 2.0, desc: 'Staggers, both hands at the mask, at 2.0 the porcelain mask SHATTERS: underneath only rows and rows of children\'s teeth and light. Slowly raises her head and looks straight at you.' },
  death: { dur: 8.0, desc: 'Scythe slips from her hand (0.8), she reaches for the last tooth on the floor, wings crumble to dust from the tips (2 to 5), sinks down, and comes apart into moths and hundreds of little teeth (5 to 7.5).' },
  gloat: { dur: 5.0, takeAt: 2.0, desc: 'You are dead. She walks up, bends down tenderly, takes a tooth (2.0), lays one silver coin where it was (3.4) and pats it.' },
};

// What it is called when somebody has to name it (death screen, practice mode), and how to live through it.
export const MOVE_INFO = {
  sweepR: { title: 'The Extraction', tip: 'Roll INTO the blade, not away from it. Its mirror comes back.' },
  sweepL: { title: 'The Extraction, Returned', tip: 'The backhand is quicker. Wait for it, then roll through.' },
  overhead: { title: 'Root Canal', tip: 'Step to the side. The point sticks in the floor: that is your turn.' },
  hook: { title: 'The Slow Hook', tip: 'She waits for you to roll first. Do not. Move on the glint.' },
  thrust: { title: 'The Probe', tip: 'Roll sideways as she lunges, or meet the point with a parry.' },
  spin: { title: 'Waltz of the Incisor', tip: 'Two turns. Roll through both, or be gone before the first.' },
  swat: { title: 'A Slap on the Wrist', tip: 'You stood under her skirt too long.' },
  snatch: { title: 'Say Aah', tip: 'Rose light cannot be parried. Roll late, to the side.' },
  snatchHit: { title: 'Say Aah', tip: 'Rose light cannot be parried. Roll late, to the side.' },
  flurry: { title: 'Bedtime Frenzy', tip: 'Four quick cuts and a slow one. The slow one is your chance.' },
  coinFan: { title: 'Small Change', tip: 'Parry a coin and it goes home to her.' },
  gust: { title: 'Moth Wind', tip: 'Harmless by itself. What comes after it is not.' },
  floss: { title: 'Between the Teeth', tip: 'Stand in the gaps between the threads until they snap.' },
  toothfall: { title: 'Milk Rain', tip: 'Keep walking. Leave every circle before it closes.' },
  dive: { title: 'Under the Pillow', tip: 'Roll when the red circle stops, then again through the ring. Silver reaches her up there.' },
};
export const MOVE_NAMES = Object.fromEntries(Object.entries(MOVE_INFO).map(([k, v]) => [k, v.title]));
