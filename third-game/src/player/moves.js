// The knight's move list. Data only, no imports: player.js runs the logic from it,
// knight.js animates to the same numbers, so blade and hit always agree.
//
// Times are seconds from the start of the move.
//   dur      whole move, back to neutral
//   active   the blade hurts between these times
//   iframes  nothing can touch you between these times
//   cancel   earliest time a buffered action may cut the move short
//   step     [from, to, metres]  forward glide baked into the move (player.js moves the body, the rig stays in place)
//   reach    metres from the knight's centre, arc = full width in degrees, tall = how high the cut goes
//   dmg / posture  damage to her health / to her balance
//   cost     stamina.  stop = hitstop seconds.  shake = camera trauma

export const RUN = 5.6, WALK = 2.3, SPRINT = 8.2;

export const MOVES = {
  // --- light chain: tap, tap, tap
  // right shoulder down to left hip
  light1: { dur: .64, active: [.15, .27], cancel: { attack: .33, dodge: .27, move: .48 }, step: [.04, .24, 1.15],
    reach: 2.7, arc: 150, tall: 3.2, dmg: 20, posture: 7, cost: 13, stop: .055, shake: .16, next: 'light2' },
  // backhand, left hip back out to the right, level
  light2: { dur: .62, active: [.14, .26], cancel: { attack: .32, dodge: .26, move: .47 }, step: [.03, .22, 1.05],
    reach: 2.75, arc: 170, tall: 3.0, dmg: 21, posture: 7, cost: 13, stop: .055, shake: .16, next: 'light3' },
  // full turn, two hands, overhead into the cloth
  light3: { dur: .92, active: [.27, .42], cancel: { attack: .60, dodge: .50, move: .72 }, step: [.10, .36, 1.7],
    reach: 3.0, arc: 120, tall: 4.2, dmg: 34, posture: 14, cost: 17, stop: .095, shake: .32, next: 'light1' },

  // --- heavy: hold to charge (heavyCharge is a held pose, player.charge goes 0..1), let go to strike
  heavyCharge: { dur: 9, full: .85, min: .20, creep: 1.2 },
  // blade from far behind, over the top, into the ground
  heavy: { dur: .88, active: [.09, .23], cancel: { attack: .54, dodge: .44, move: .66 }, step: [.02, .18, 1.9],
    reach: 3.2, arc: 110, tall: 4.6, dmg: 38, dmgFull: 74, posture: 18, postureFull: 40, cost: 24, stop: .11, shake: .42, next: 'light2' },
  // a coin spent on the blade: silver, enormous, same body as heavy but leaping
  coin: { dur: 1.12, active: [.24, .42], cancel: { attack: .78, dodge: .64, move: .90 }, step: [.02, .32, 3.4], hop: 1.1,
    reach: 4.3, arc: 130, tall: 6.0, dmg: 150, posture: 55, cost: 20, stop: .17, shake: .75, next: 'light1', armour: true },

  // --- out of movement
  // straight thrust out of a roll
  rollAttack: { dur: .62, active: [.12, .25], cancel: { attack: .36, dodge: .30, move: .47 }, step: [.02, .22, 1.8],
    reach: 3.1, arc: 70, tall: 3.0, dmg: 24, posture: 9, cost: 13, stop: .06, shake: .2, next: 'light2' },
  // leaping cut out of a sprint
  sprintAttack: { dur: .86, active: [.26, .42], cancel: { attack: .56, dodge: .48, move: .68 }, step: [.0, .38, 3.2], hop: .85,
    reach: 3.0, arc: 110, tall: 4.4, dmg: 36, posture: 14, cost: 18, stop: .09, shake: .3, next: 'light2' },
  // right after a parry or a perfect dodge: spin and cut
  counter: { dur: .70, active: [.12, .28], cancel: { attack: .40, dodge: .32, move: .52 }, step: [.0, .20, 2.4],
    reach: 3.2, arc: 200, tall: 4.4, dmg: 46, posture: 20, cost: 8, stop: .12, shake: .4, next: 'light2' },
  // right after a clean parry: all of him behind the point, in under her ribs (.16), and wrenched out again (.46)
  answer: { dur: .88, active: [.14, .24], active2: [.44, .54], cancel: { attack: .62, dodge: .56, move: .70 }, step: [.0, .17, 3.0],
    reach: 3.4, arc: 80, tall: 4.4, dmg: 36, dmg2: 34, posture: 15, cost: 8, stop: .13, shake: .4, next: 'light1' },
  // she is down: plant a foot, drive it in (hit at .62), wrench it out (hit at 1.35)
  execute: { dur: 2.0, active: [.60, .68], active2: [1.32, 1.42], cancel: { attack: 1.7, dodge: 1.6, move: 1.75 }, step: [.05, .45, 1.2],
    reach: 4.5, arc: 200, tall: 6.0, dmg: 90, dmg2: 130, posture: 0, cost: 0, stop: .2, shake: .8, next: 'light1', armour: true, iframes: [0, 1.9] },

  // --- defence
  dodge: { dur: .62, iframes: [.0, .36], cancel: { attack: .36, dodge: .46, move: .50 }, dist: 4.5, cost: 16, perfect: .15, close: .25 },
  backstep: { dur: .46, iframes: [.0, .27], cancel: { attack: .26, dodge: .32, move: .36 }, dist: 2.9, cost: 11, perfect: .14, close: .20 },
  // out of a sprint: down on one hip and along the linen, under her blade and under her hem
  slide: { dur: .74, iframes: [.03, .42], cancel: { attack: .32, dodge: .54, move: .58 }, dist: 6.4, cost: 18, perfect: .16, close: .30 },
  // out of a perfect roll: up on one knee, facing her, the blade already drawn back
  poise: { dur: .52, cancel: { attack: .0, dodge: .06, parry: .0, move: .09 } },
  // blade snaps up across the body. catch = the window that turns a blow
  parry: { dur: .46, catch: [.0, .20], clean: .085, late: .145, cancel: { attack: .30, dodge: .26, move: .36 }, cost: 9 },
  // still holding after the snap: blade stays across the body, legs keep walking under it (upper body only)
  guard: { dur: 99, upper: true, speed: 2.7, drain: 1.5 },
  // a blow taken on the blade: shoved back, feet sliding
  guardHit: { dur: .34, cancel: { dodge: .16, parry: .10, attack: .24, move: .24 }, back: 1.5 },
  // too much for the arms: blade knocked wide, open for a moment
  guardBreak: { dur: 1.05, cancel: { dodge: .80, attack: 1.0, move: .9 }, back: 2.2 },
  // a quick cut of his that met the shaft of hers: the arms fly back, the combo is over, feet and guard are not
  turned: { dur: .50, cancel: { dodge: .10, parry: .08, attack: .34, move: .34 } },
  // a blow turned: blade rings, one step back, everything may cancel it
  parryHit: { dur: .42, iframes: [.0, .42], cancel: { attack: .05, dodge: .05, parry: .10, move: .24 }, back: .7 },

  // --- teeth
  // pull one of your own out and throw it (leaves the hand at .30)
  bait: { dur: .66, release: .30, cancel: { attack: .46, dodge: .40, move: .52 }, cost: 0 },
  // sweep a tooth off the floor without stopping (upper body only, over the run)
  grab: { dur: .34, upper: true },
  // a rotten one goes in: a shudder, a shake of the head (upper body only, over the run)
  sour: { dur: .62, upper: true },

  // --- pain
  hurt: { dur: .46, cancel: { dodge: .30, attack: .40, move: .38 }, back: 1.6 },
  // thrown on your back, get up at .75. iframes until you stand
  knock: { dur: 1.28, iframes: [.10, 1.12], cancel: { dodge: .80, attack: 1.12, move: 1.05 }, back: 5.2 },
  // in her fist. pose loops until the boss lets go, then knock
  held: { dur: 99 },
  death: { dur: 3.2 },

  // --- theatre
  intro: { dur: 4.0 },     // sitting asleep against the sword, lifts the head, stands, draws (standing by 3.2)
  victory: { dur: 4.0 },   // plants the sword, one knee, looks at the tooth in the open palm
};

export const STAMINA = { max: 100, regen: 46, delay: .42, delayEmpty: 1.0, sprint: 9 };
