// Everything she can do to you. Data only, no imports.
// Seconds live in anims.js (CLIPS): when the blade cuts there, it hurts here. This table is the rest of it.
//
//   clip     animation to play (default: the attack's own name)
//   dmg      health it takes: 10 is one tooth
//   kind     what sort of blow the player feels: slash stab slam bite grab buffet projectile
//   parry    balance she loses when you turn it. 0 = cannot be parried (red glint)
//   stops    a parry ends the attack (otherwise she cuts on through it, like the flurry)
//   range    distance to you at which she likes to start it [from, to]
//   room     she glides back first if you are closer than this
//   weight   how fond she is of it in phase 1 and in phase 2
//   lunge    the most she glides forward, gap = how far from you she wants to end up
//            (closer than that, and she swings stepping back)
//   turn     degrees per second she can follow you while winding up (never while the blade moves)
//   rest     seconds before she may use it again
//   hold     [clip time, most seconds] the windup can hang there to catch people who roll too early
//   title, tip   for the death screen: what got you, and what to do about it

export const ATTACKS = {
  // ---- phase 1: the collector ------------------------------------------------------------------
  sweep: { dmg: 20, kind: 'slash', parry: 34, stops: true, range: [2.3, 7.6], weight: [10, 5], lunge: 3.2, gap: 3.7, turn: 230, rest: 1.5, hold: [.62, .38],
    title: 'The Sickle', tip: 'Roll through the blade, not away from it. The second cut comes back the other way.' },
  sweep2: { dmg: 20, kind: 'slash', parry: 34, stops: true, range: [0, 8], weight: [0, 0], lunge: 3.0, gap: 3.6, turn: 260, rest: 0, hold: [.36, .42],
    title: 'The Sickle, Returning', tip: 'She waits for the early roll. Watch the blade, not your nerves.' },
  overhead: { dmg: 30, kind: 'slam', parry: 42, stops: true, range: [0, 7.5], weight: [8, 5], lunge: 2.6, gap: 4.2, turn: 190, rest: 5, hold: [.85, .5],
    title: 'The Hook', tip: 'It buries itself in the linen. Step aside, then help yourself.' },
  thrust: { dmg: 20, kind: 'stab', parry: 46, stops: true, range: [4.5, 11], weight: [8, 5], lunge: 6.2, gap: 3.2, turn: 280, rest: 4,
    title: 'The Probe', tip: 'Straight and honest. It is the easiest blow of hers to turn: guard as it leaves her shoulder.' },
  backhand: { dmg: 20, kind: 'slash', parry: 30, stops: true, range: [0, 4.5], weight: [0, 0], lunge: 0, gap: 3, turn: 0, rest: 2.5,
    title: 'The Backhand', tip: 'She knows when you live behind her. Do not stay the night.' },
  coinfan: { dmg: 10, kind: 'projectile', parry: 8, range: [0, 24], room: 7, weight: [6, 3], lunge: 0, gap: 0, turn: 200, rest: 7,
    title: 'Loose Change', tip: 'Guard as a coin arrives and you may keep it.' },
  dive: { dmg: 30, kind: 'slam', parry: 0, range: [0, 40], weight: [7, 5], lunge: 0, gap: 0, turn: 200, rest: 13,
    title: 'The Night Visit', tip: 'Roll towards her as she comes. With a torn wing she cannot land it.' },
  buffet: { dmg: 0, kind: 'buffet', parry: 0, range: [0, 3.6], weight: [1.5, 1], lunge: 0, gap: 0, turn: 60, rest: 7,
    title: 'The Draught', tip: 'Her wings spread before they clap. Roll through the wind.' },
  extract: { dmg: 20, kind: 'grab', parry: 0, range: [0, 8.5], weight: [5, 5], lunge: 6.4, gap: 1.5, turn: 210, rest: 11, hold: [.7, .3],
    title: 'The Extraction', tip: 'An open hand and a red glint cannot be turned. Roll past it: she overreaches, and pays for it.' },

  spitback: { dmg: 10, kind: 'projectile', parry: 8, range: [0, 24], weight: [0, 0], lunge: 0, gap: 0, turn: 200, rest: 0,
    title: 'Return to Sender', tip: 'It was your tooth. Guard as it arrives, and it is hers again.' },
  pluck: { dmg: 10, kind: 'projectile', parry: 8, range: [6.5, 24], weight: [0, 4], lunge: 0, gap: 0, turn: 200, rest: 17,
    title: 'One of Her Own', tip: 'She throws you a bad one. Guard it back to her, or cut her before it leaves her hand.' },
  clapback: { dmg: 0, kind: 'buffet', parry: 8, range: [0, 24], weight: [0, 0], lunge: 0, gap: 0, turn: 260, rest: 0,
    title: 'The Volley', tip: 'She insists. So do you: guard once more.' },

  // ---- phase 2: the mouth ----------------------------------------------------------------------
  flurry: { dmg: 10, last: 20, kind: 'slash', parry: 15, stops: false, range: [0, 7], weight: [0, 8], lunge: 1.7, gap: 3.4, turn: 210, rest: 9,
    title: 'The Cleaning', tip: 'Four quick cuts, one breath, then the one that counts. Turn that one.' },
  spin: { dmg: 20, kind: 'slash', parry: 0, range: [2.2, 6.5], weight: [0, 5], lunge: 5.5, gap: 2.2, turn: 130, rest: 9,
    title: 'The Waltz', tip: 'Two full turns. Leave the floor to her, or roll in as the blade goes by.' },
  bite: { dmg: 20, kind: 'bite', parry: 26, stops: false, range: [0, 9], weight: [0, 8], lunge: 5.2, gap: 1.9, turn: 260, rest: 7,
    title: 'The Mouth', tip: 'It always bites three times, and the third is late.' },
  bite3: { dmg: 30, kind: 'bite', parry: 50, stops: true, range: [0, 9], weight: [0, 0], lunge: 6.2, gap: 1.9, turn: 210, rest: 0, hold: [.6, .3],
    title: 'The Mouth, Closing', tip: 'Let the last bite find the floor. Then her head is in reach.' },
  scream: { dmg: 15, kind: 'slam', parry: 0, range: [0, 16], weight: [0, 5], lunge: 0, gap: 0, turn: 90, rest: 14,
    title: 'The Scream', tip: 'Three rings. Roll through each one as it reaches your feet, or cut a bad tooth into that open mouth.' },
  rain: { dmg: 15, kind: 'slam', parry: 0, range: [0, 40], weight: [0, 6], lunge: 0, gap: 0, turn: 60, rest: 18,
    title: 'Everyone Else\'s Teeth', tip: 'Keep walking. Some of what falls is worth picking up.' },
  divechain: { dmg: 20, kind: 'slam', parry: 0, range: [0, 40], weight: [0, 6], lunge: 0, gap: 0, turn: 200, rest: 22,
    title: 'Three Night Visits', tip: 'Tear a wing and she will not try this twice.' },
  rootcanal: { dmg: 20, kind: 'slam', parry: 0, range: [0, 18], room: 6, weight: [0, 6], lunge: 0, gap: 0, turn: 120, rest: 13,
    title: 'Root Canal', tip: 'The cloth splits before the roots come up. Walk sideways, then run at her.' },
};

// What she says. Few words, always polite.
export const LINES = {
  first: 'Still awake, little one?',
  manners: 'Such manners. For your trouble.',
  rude: 'No manners at all.',
  again: ['Back so soon?', 'Again, then.', 'You are in credit, little one.', 'You left your sword. I left a coin.', 'I do so love a regular.'],
  sameAgain: 'Shall we try that one again?',
  steal: ['Paid for.', 'I am not a thief.', 'And a coin for you.', 'Fair is fair.'],
  bait: ['Is that for me?', 'Oh, you shouldn\'t have.'],
  baitLearned: 'Twice, little one?',
  clash: 'Oh! You have been practising.',
  fed: 'One does not... speak... with a full mouth.',
  light: 'Is that all you know?',
  fedLearned: 'Step away from that.',
  under: 'Get out from under there!',
  vain: 'Let me just - oh. Oh, no.',
  bitten: 'You bit me. You BIT me!',
  spent: 'One moment... little one.',
  loose: 'That one was loose.',
  returned: 'That was yours.',
  volley: 'Oh no. I insist.',
  care: 'You do not even look after them.',
  notThat: 'Not that one.',
  gag: 'When did you last brush?',
  sniff: 'And this one is fresh?',
  rotLearned: 'No, thank you.',
  white: 'They were so white when I took them.',
  rolls: 'Tumble, tumble.',
  left: 'Always to the left, little one.',
  right: 'Always to the right, little one.',
  parries: 'You like to wait for it. So do I.',
  guard: 'Come out from behind that.',
  dance: 'Oh, well danced. Here.',
  behind: 'It is rude to stand behind a lady.',
  far: 'I make house calls.',
  greedy: 'Greedy.',
  last: 'Only a few left. Hold still.',
  one: 'The last one. I shall frame it.',
  wing: 'That was my good wing.',
  open: 'Open wide.',
  caughtCoin: 'Keep the change.',
  robbed: ['Those were counted.', 'Put that back.'],
  bored: 'I have eleven more houses tonight.',
  phase: 'You want to see where they go?',
  slain: 'And who... will pay... for mine?',
  paid: 'Fair is fair.',
  slain_whole: 'You kept... all ten. And who... will pay... for mine?',
  paid_whole: 'Fair is fair. Look after them.',
  won_close: 'So close, little one. So very close.',
  won_soon: 'Already? Sweet dreams.',
  // the night after a morning
  night_struck: 'You broke my face. I had it mended.',
  night_paid: 'You paid me once, little one. It made me hungry.',
  // the next night, about the last one
  night_rolls: 'You roll in your sleep, little one.',
  night_guard: 'You hid behind that last night, too.',
  night_behind: 'Stay where I can see you tonight.',
  night_under: 'Not under the skirts tonight, please.',
  night_baits: 'What did you bring me tonight?',
  night_spoiled: 'No more sweets from you.',
  night_parries: 'Shall we dance again?',
  night_greedy: 'Greedy last night. Greedy tonight?',
  night_bitten: 'No biting tonight.',
  night_light: 'Do hit me properly tonight.',
  night_far: 'Do come a little closer tonight.',
  night_charge: 'No more long wind-ups, I hope.',
  night_robbed: 'I have counted them this time.',
  night_snatched: 'Slower hands tonight, if you please.',
  won: 'Sleep now. I left something under your pillow.',
};
