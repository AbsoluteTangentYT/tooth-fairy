// The ears of the fight: what happens gets its sound here, and the score hears how the fight is going.
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

const SWING = {
  light1: ['swing_light', 1], light2: ['swing_light', 1.06], light3: ['swing_light', 0.88, 1.2],
  heavy: ['swing_heavy', 1], coin: ['swing_coin', 1], rollAttack: ['swing_light', 0.95], sprintAttack: ['swing_heavy', 1.14],
  answer: ['swing_heavy', 1.12], counter: ['swing_heavy', 1.2], execute: ['swing_heavy', 0.92], execute2: ['swing_heavy', 0.8],
};
const SCYTHE = {
  sweep: ['scythe', 1], sweep2: ['scythe', 1.08], overhead: ['scythe_heavy', 1], thrust: ['scythe_fast', 0.9], backhand: ['scythe_fast', 1.05],
  coinfan: ['coin_throw', 1], extract: ['swing_heavy', 0.7], dive: ['scythe_heavy', 0.9], divechain: ['scythe_heavy', 0.95],
  flurry: ['scythe_fast', 1.1], spin: ['scythe', 0.92], bite: ['swing_heavy', 0.62], bite3: ['swing_heavy', 0.55],
};

export function wireEvents(game, audio) {
  const { play, loop, duck, muffle, score } = audio;
  const on = (names, fn) => { for (const n of names.split(' ')) game.events.on(n, (e) => fn(e || {})); };
  const phase2 = () => (game.boss?.phase || 1) === 2;
  const practice = () => !!game.practice;

  let act = 0, flow = 0, idle = 0, chain = 0, chainRest = 0, gathered = 0, gatherRest = 0, charge = null, beatAt = 0, creakIn = 9, chatterIn = 5, tripIn = 8, tickAt = 0, dawnIn = 0, storm = false, soles = 0, apart = 0, humIn = 6, hum = null;
  const beds = {}, falls = [];

  // everything he does well without losing a tooth makes his own tune in the score a little surer of itself
  const proud = (v) => { flow = clamp(flow + v, 0, 1); idle = 0; };

  // ---------------------------------------------------------------- the knight

  on('player:step', ({ pos, speed = 3 }) => {
    play(speed > 4 ? 'step_run' : 'step', { pos, vol: 0.55 + speed * 0.07 });
    if (soaked(pos)) soles = 1;
    if (soles > 0.15) { play('step_wet', { pos, vol: soles * (0.7 + speed * 0.08) }); soles *= 0.72; }       // it sticks to him for a few steps
  });
  const soaked = (pos) => !!(game.world?.foul?.(pos.x, pos.z) || game.fx?.ground?.foul?.(pos.x, pos.z));
  on('player:roll', ({ pos, kind }) => { if (kind === 'slide') play('slide', { pos }); else play('roll', kind === 'backstep' ? { pos, vol: 0.6, pitch: 1.18 } : { pos }); hush(); });
  on('player:swing', ({ pos, kind }) => {
    const [name, pitch, vol] = SWING[kind] || SWING.light1;
    play(name, { pos, pitch, vol });
    if (kind === 'heavy' || kind === 'coin') hush();
  });
  on('player:charge', ({ pos }) => { hush(); charge = play('charge', { pos }); });
  on('player:charged', ({ pos, coin }) => { play('charged', { pos, semi: coin ? 5 : 0 }); if (coin) play('coin_flip', { pos, vol: 0.7 }); });
  const hush = () => { if (charge) { charge.stop(0.08); charge = null; } };
  on('player:guard', ({ pos }) => play('guard', { pos }));
  on('player:nostamina', () => play('no_stamina'));
  on('player:nocoin player:lasttooth', () => play('ui_back', { vol: 0.8, pitch: 0.8 }));
  on('player:lock', ({ on: held }) => play('lock', { pitch: held ? 1.1 : 0.85 }));
  on('player:struggle', ({ amount = 0 }) => play('guard', { pitch: 1 + clamp(amount, 0, 1) * 0.5, vol: 1.2 }));

  // the best sound in the game belongs to the best thing the player can do
  on('player:parry', ({ pos, hit, grade }) => {
    hush();
    proud(grade === 'clean' ? 0.4 : grade === 'late' ? 0.1 : 0.28);
    if (grade === 'late') { play('parry_late', { pos }); play('parry', { pos, vol: 0.45, pitch: 0.84, lp: 2600 }); duck(0.2, 0.5); act = Math.max(act, 0.7); return; }
    play('parry', { pos, pitch: grade === 'clean' ? 1.03 : 1 });
    if (grade === 'clean') play('ring_clean', { when: score.accentTime(2, 0.03), semi: score.note(0) });
    duck(grade === 'clean' ? 0.5 : 0.32, grade === 'clean' ? 0.2 : 0.35);
    act = 1;
    // and the orchestra answers with a bell in its own key, on the next beat
    play('bell', { when: score.accentTime(1, 0.1), semi: score.note(chain % 3), vol: 0.9 });
    if (hit?.name === 'coinfan') play('coin_get', { pos });
  });
  // two blades meet. what he knocks out of the air only pings
  on('player:clash', ({ pos, thrown, name }) => {
    hush();
    if (thrown) { if (name !== 'spitback') { play('coin_hit', { pos, pitch: 1.2 }); play('coin_drop', { pos, delay: 0.12, vol: 0.8 }); } return; }
    proud(0.35); play('clash', { pos }); play('bell', { when: score.accentTime(1, 0.12), semi: score.note(2) });
    duck(0.6, 0.15); act = 1;
  });
  on('player:under', ({ pos }) => { play('graze', { pos, pitch: 0.7, vol: 1.3 }); play('rustle', { pos, vol: 1.8, pitch: 1.2 }); proud(0.25); });
  on('player:last', ({ on: last }) => {
    if (last && !beds.last) { play('charged', { pitch: 0.75 }); beds.last = loop('last_string', { fadeIn: 1.2 }); }
    if (!last && beds.last) { beds.last.stop(0.8); beds.last = null; }
  });
  // her fingers come close: now
  on('player:bitesoon', ({ pos }) => { play('tell', { pos, semi: score.note(2), pitch: 1.35, vol: 0.9 }); duck(0.4, 0.3); });
  on('player:bite', ({ pos }) => { play('snap', { pos }); play('cry_scream', { pos, delay: 0.08, vol: 0.7, pitch: 1.25 }); play('cry_mmf', { pos, delay: 0.95 }); duck(0.8, 0.2); act = 1; proud(0.4); });
  on('player:dodged', ({ pos }) => play('pass', { pos }));
  on('player:graze', ({ pos }) => play('graze', { pos }));
  on('player:block', ({ pos, hit }) => { play('block', { pos, pitch: 1.08 - clamp((hit?.damage || 10) / 100, 0, 0.3) }); duck(0.12, 0.6); act = Math.max(act, 0.6); });
  on('player:guardbreak', ({ pos }) => { play('guard_break', { pos }); duck(0.4, 0.3); });
  on('player:perfect', ({ pos }) => { play('perfect', { pos }); muffle(620, 0.3); act = Math.min(1, act + 0.35); proud(0.2); });
  on('player:hurt', ({ pos, hit }) => {
    hush();
    const hard = (hit?.damage || 10) >= 25;
    flow = 0;
    play('hurt', { pos });
    if (hard) play('knock', { pos, delay: 0.03 });
    duck(hard ? 0.5 : 0.25, hard ? 0.2 : 0.4);
    muffle(hard ? 420 : 900, hard ? 0.34 : 0.14);
    chain = 0;
  });
  on('player:shoved', ({ pos }) => play('knock', { pos, vol: 0.5 }));
  on('land', ({ pos, strength = 0.5 }) => play('land', { pos, vol: 0.6 + strength * 0.8, pitch: 1.1 - strength * 0.25 }));
  on('player:death', ({ pos }) => {
    hush();
    if (!game.player?.lies) { play('collapse', { pos, delay: 0.12 }); return; }
    // thrown flat. The world is slow just then, so the floor comes late
    play('knock', { pos, vol: 0.8 }); falls.push(play('fall_flat', { pos, delay: 1.1 }), play('hand_down', { pos, delay: 3 }));
  });
  on('state', ({ from, to }) => {
    if (to === 'title') { sun(false); calm(); }
    if (to === 'fight' && from === 'dead') play('wake');
    if (to === 'fight' && from !== 'dead') play('draw', { vol: 0.8 });
    if (to === 'victory') dawnIn = 6.2;
  });
  on('fight:start', () => { act = 0.25; });
  on('pause', ({ on: held }) => { play('ui_pause', { pitch: held ? 1 : 1.12 }); audio.shut(held); });

  // ---------------------------------------------------------------- her body

  // kinds: light, heavy, charge (a full one), art (a coin on the blade), riposte (in, then out again)
  on('boss:hit', ({ pos, part = '', kind = '', result, damage = 10, hit }) => {
    const crit = result === 'crit';
    proud(crit ? 0.12 : 0.045);
    if (kind === 'riposte') { if (hit?.id?.endsWith('b')) play('riposte_out', { pos, offset: 0.08 }); else play('riposte_in', { pos, offset: 0.13 }); }
    else if (kind === 'art') play('hit_coin', { pos });
    else if (kind === 'tooth') play('hit_light', { pos, vol: 0.5, pitch: 0.8 });          // the splat does the talking
    else if (kind === 'heavy' || kind === 'charge' || crit) play('hit_heavy', { pos, pitch: kind === 'charge' ? 0.88 : 1, vol: kind === 'charge' ? 1.1 : 1 });
    else play('hit_light', { pos });
    if (part.startsWith('wing')) play('hit_wing', { pos });
    if (part === 'head') play(phase2() ? 'tooth_big' : 'hit_mask', { pos, vol: phase2() ? 0.5 : 1, pitch: phase2() ? 1.5 : 1 });
    if (part === 'head' && phase2()) { play('rip', { pos, vol: 0.4, pitch: 1.6 }); play('tooth_land', { pos, delay: 0.75, pitch: 0.85 }); if (damage > 25) play('tooth_land', { pos, delay: 0.9, pitch: 0.95 }); }       // some of hers come out
    if (part !== 'head' && kind !== 'tooth' && !part.startsWith('wing')) play('silk', { pos, delay: 0.03, vol: 0.6 + damage * 0.012 });     // that one stays in the dress
    // his teeth rattle inside her: there is something to be had back
    const has = game.boss?.stolen || 0;
    if (part !== 'head') for (let i = 0; i < Math.min(has, 4); i++) play('tooth_land', { pos, delay: 0.06 + i * 0.055 + Math.random() * 0.03, pitch: 1.45 + Math.random() * 0.4, vol: 0.55, lp: 3800 });
    if (kind === 'riposte' || kind === 'art') duck(0.35, 0.3);
    act = Math.min(1, act + 0.05 + damage * 0.006);
    // every blow in a row plays the next note of the chord the orchestra is on
    chainRest = 2.4;
    play('note', { when: score.accentTime(4, 0.02), semi: score.note(chain) - (chain > 8 ? 12 : 0), vol: 0.45 + Math.min(0.5, chain * 0.06) });
    chain = Math.min(chain + 1, 11);
    if (Math.random() < (crit || damage > 25 ? 0.95 : 0.4)) play('cry_hurt', { pos, delay: 0.03 });
  });
  on('boss:shorn', ({ pos }) => { play('shorn', { pos, delay: 0.04 }); if (!audio.talking && Math.random() < 0.4) play('cry_gasp', { pos, delay: 0.3, pitch: 1.15, vol: 0.8 }); });
  on('boss:evade', ({ pos }) => { play('rustle', { pos, vol: 1.4 }); play('flap', { pos, vol: 1.3 }); if (Math.random() < 0.3) play('cry_ha', { pos }); });
  on('boss:flap', ({ pos, strength = 0.5 }) => play('flap', { pos, vol: 0.3 + strength * 0.7, pitch: 1.08 - strength * 0.2 }));
  on('boss:step', ({ pos }) => play('step_boss', { pos }));
  on('boss:parried', ({ pos }) => { play('cry_gasp', { pos, delay: 0.06 }); });
  on('boss:stagger', ({ pos }) => play('rustle', { pos, vol: 1.5 }));
  on('boss:stancebreak', ({ pos }) => { play('stagger', { pos }); play('cry_gasp', { pos, delay: 0.05, pitch: 1.05 }); duck(0.8, 0.1); score.hold(3); });
  on('boss:kneel', ({ pos, why }) => {
    storm = false;
    if (why === 'fall') { play('stagger', { pos, vol: 0.7 }); score.hold(2); }
    // out of breath, and so is the orchestra: all you hear is her. Now or never
    if (why === 'spent') { play('stagger', { pos, vol: 0.8 }); play('cry_gasp', { pos, delay: 0.9, pitch: 0.8 }); play('cry_cough', { pos, delay: 1.9, vol: 0.8 }); score.hold(3.6); }
    play('coin_drop', { pos, delay: 0.5 });
  });
  on('boss:wingbreak', ({ pos }) => { play('wing_break', { pos }); play('cry_scream', { pos, delay: 0.1, vol: 0.8, pitch: 1.1 }); duck(0.9, 0.1); score.hold(2.4); });
  on('boss:crash', ({ pos }) => { play('slam_big', { pos }); play('cry_hurt', { pos }); });

  // ---------------------------------------------------------------- her work

  on('boss:attack', ({ name, pos, unblockable }) => {
    act = Math.min(1, act + (unblockable ? 0.3 : 0.18));
    play('rustle', { pos });
    score.fight();
    if (Math.random() < 0.45) play('cry_effort', { pos, delay: 0.12, vol: 0.8 });
    if (phase2() && Math.random() < 0.4) play('chatter', { pos, vol: 0.8 });
    if (name === 'extract') play('cry_hum', { pos, vol: 0.7 });
  });
  on('boss:tell', ({ pos, unblockable }) => { play(unblockable ? 'tell_red' : 'tell', { pos, semi: unblockable ? 0 : score.note(0) }); duck(0.22, 0.6); });       // the score holds its breath for the warning
  on('boss:swing', ({ name, pos, n = 0 }) => {
    const [sound, pitch] = SCYTHE[name] || SCYTHE.sweep;
    play(sound, { pos, pitch: pitch * (1 + (n % 3) * 0.04) });
  });
  on('boss:swoop', ({ pos }) => play('dive', { pos }));
  on('slam', ({ pos, strength = 0.7 }) => {
    if (strength > 0.85) play('slam_big', { pos, vol: Math.min(1.1, strength) });
    else play('slam', { pos, vol: 0.4 + strength * 0.7 });
    if (strength > 0.6) duck(0.18, 0.55);
  });
  // the shaft held across: she has had enough of quick cuts. A dull no, or a loud yes
  on('boss:ward', ({ pos, up, turned, broken }) => {
    if (broken) { play('ward_break', { pos }); play('cry_gasp', { pos, delay: 0.05 }); duck(0.5, 0.25); act = 1; proud(0.25); }
    else if (turned) { play('ward_turn', { pos }); duck(0.12, 0.6); if (!audio.talking && Math.random() < 0.35) play('cry_wag', { pos, delay: 0.35 }); }
    else if (up) play('ward_up', { pos });
  });
  on('boss:stuck', ({ pos }) => play('stuck', { pos }));
  on('boss:bite', ({ pos, last }) => play('bite', { pos, pitch: last ? 0.86 : 1 }));
  on('boss:scream', ({ pos }) => { play('cry_scream', { pos }); duck(1.1, 0.25); });
  on('boss:rain', ({ pos }) => play('chatter', { pos, vol: 1.6 }));
  on('boss:grab', ({ pos }) => { play('grab', { pos }); play('cry_ooh', { pos, delay: 0.1 }); duck(0.9, 0.3); });
  on('boss:grabbreak', ({ pos }) => { play('guard_break', { pos, pitch: 1.2 }); play('cry_gasp', { pos }); });
  on('boss:pulled', ({ pos }) => { play('extract', { pos, offset: 0.5 }); play('coin_flip', { pos, delay: 0.7 }); });
  on('boss:mark', ({ mark, clip, pos }) => {
    if (clip === 'gag') gag(mark, pos);
    else if (mark === 'gust') { play('gust', { pos }); duck(0.3, 0.5); }
    else if (mark === 'takeoff') play('takeoff', { pos });
    else if (mark === 'coins') play('coin_get', { pos, vol: 0.9 });
    else if (mark === 'tug') play('stuck', { pos, pitch: 1.2, vol: 0.6 });
    else if (mark === 'free') play('rip', { pos });
    else if (mark === 'drill') play('drill', { pos });
    else if (mark === 'spit') play('tooth_throw', { pos, vol: 1.2, pitch: 0.8 + Math.random() * 0.3 });
    else if (mark === 'inhale') play('cry_inhale', { pos });
    else if (mark === 'close' && clip === 'paid') play('coin_get', { pos, vol: 0.9, pitch: 0.8 });
    else if (mark === 'close' && clip !== 'extract') play('grab', { pos, vol: 0.5, pitch: 1.2 });
    else if (mark === 'clang') play('hit_stone', { pos, vol: 1.2 });
    else if (mark === 'crack') { play('mask_crack', { pos }); }
    else if (mark === 'step') play('step_boss', { pos });
    else if (mark === 'cough') play(phase2() ? 'cry_cough' : 'cry_ahem', { pos, vol: phase2() ? 0.7 : 1 });
    else if (mark === 'curtsy') { play('rustle', { pos, vol: 1.6, pitch: 0.85 }); play('bell', { when: score.accentTime(1, 0.15), semi: score.note(0) }); }
    else if (mark === 'rise') play('rustle', { pos, vol: 1.3 });
    else if (mark === 'fall') play('scythe_heavy', { pos, vol: 0.5, pitch: 0.8 });
    else if (mark === 'land' && clip !== 'dive') { play('step_boss', { pos, vol: 1.3 }); if (clip === 'death') play('coin_tower', { pos, vol: 0.6 }); }
    else if (mark === 'take' || mark === 'coin') play('coin_flip', { pos });
    else if (mark === 'dissolve') play('dissolve', { pos });
    else if (mark === 'reach' && clip === 'death') play('dissolve', { pos, delay: 0.4 });
  });

  // ---------------------------------------------------------------- her manners

  on('boss:line', ({ id, pos }) => {
    if (id === 'white') { storm = true; play('cry_inhale', { pos, vol: 0.8 }); }
    if (play(`say_${id}`, { pos, variant: phase2() ? 1 : 0 })) audio.giveWay((audio.length(`say_${id}`) || 1) * 0.9);
  });
  on('boss:gesture', ({ name, pos }) => { if (!audio.talking) play(name === 'chatter' ? 'chatter' : `cry_${name}`, { pos, vol: name === 'chatter' ? 1.6 : 1 }); });
  on('boss:notice', ({ pos }) => {
    // two notes, like somebody who raises an eyebrow
    const t = score.accentTime(4, 0.02), i = 3 + Math.floor(Math.random() * 3);
    play('note', { when: t, semi: score.note(i), vol: 0.5, pos });
    play('note', { when: t + 0.13, semi: score.note(i + 1), vol: 0.6, pos });
  });
  on('boss:laugh', ({ pos }) => play('cry_laugh', { pos }));
  on('boss:lure', ({ pos }) => play('cry_ooh', { pos, vol: 0.9 }));
  on('boss:stole', ({ pos }) => { play('coin_flip', { pos }); play('coin_drop', { pos, delay: 0.55 }); });
  on('boss:courtesy boss:caught', ({ pos }) => play('bell', { pos, semi: score.note(1), vol: 0.7 }));
  on('coin:caught', ({ pos }) => { play('coin_get', { pos }); play('coin_flip', { pos, delay: 0.1 }); });
  on('coin:pay', ({ pos }) => { play('coin_flip', { pos }); });
  on('boss:beaten', ({ pos }) => { score.ending(false); score.set('beaten'); muffle(520, 0.5); play('slam_big', { pos, pitch: 0.8, vol: 0.9 }); play('bell', { semi: -12, delay: 0.05 }); play('stagger', { pos }); play('cry_gasp', { pos, delay: 0.5, pitch: 0.85 }); });
  // the coin lands in her hand, and for the first time tonight the third is a major one
  on('boss:paid', () => { score.ending(true); score.set('none', { fade: 1 }); [0, 4, 7, 12].forEach((semi, i) => play('bell', { semi, delay: 0.45 + i * 0.3, vol: 0.9 - i * 0.12 })); });
  on('boss:triumph', () => { act = 0; });
  on('boss:land', ({ pos }) => { play('slam_big', { pos }); play('step_boss', { pos }); });

  // the mask
  on('boss:crack', () => { score.set('change'); });
  on('boss:maskbreak', ({ pos }) => { play('mask_break', { pos }); muffle(300, 0.25); duck(0.6, 0.05); });
  on('boss:phase', ({ pos }) => { play('cry_roar', { pos }); play('slam_big', { pos, delay: 0.05 }); act = 1; });
  on('boss:death', ({ pos, paid }) => {
    score.ending(paid);
    play('cleanse', { delay: paid ? 4.4 : 5.9 });       // everything is white again just as the orchestra opens up
    if (!paid) play('cry_death', { pos, delay: 0.15 });
    act = 0;
  });

  // ---------------------------------------------------------------- teeth, coins, the place

  on('teeth:lost', ({ n = 1, pos }) => {
    for (let i = 0; i < Math.min(n, 4); i++) play('tooth_out', { pos, delay: 0.02 + i * 0.075, pitch: 1 + i * 0.05 });
  });
  // a tooth that has been knocked out once already does not survive the second time
  on('teeth:shatter', ({ n = 1, pos, rotten }) => {
    if (rotten) { play('rot_out', { pos }); play('rot_out', { pos, delay: 0.09, pitch: 1.25, vol: 0.7 }); n = Math.max(0, n - (+rotten || 1)); }
    for (let i = 0; i < Math.min(n, 3); i++) { play('mask_crack', { pos, delay: i * 0.06, pitch: 1.75 + i * 0.12, vol: 0.55 }); play('tooth_land', { pos, delay: 0.05 + i * 0.07, pitch: 1.5, vol: 0.9 }); } });
  on('coins:robbed', ({ pos }) => { play('coin_get', { pos, vol: 1.2 }); play('coin_get', { pos, delay: 0.09, pitch: 1.12, vol: 1.2 }); play('coin_drop', { pos, delay: 0.16 }); });
  on('tooth:land', ({ pos, strength = 0.5 }) => play('tooth_land', { pos, vol: 0.5 + strength }));
  on('coin:land', ({ pos, strength = 0.5 }) => play('coin_drop', { pos, vol: 0.5 + strength }));
  on('tooth:pickup', ({ pos, rotten }) => {
    if (rotten) { play('rot_in', { pos }); trip(0.9); gathered = 0; return; }
    // teeth won back in a row climb up the chord
    play('tooth_in', { pos, semi: score.note(gathered) });
    gathered = Math.min(gathered + 1, 5); gatherRest = 1.6;
  });
  on('coin:pickup', ({ pos }) => play('coin_get', { pos }));
  on('player:baitstart', ({ pos }) => play('tooth_pull', { pos }));
  on('player:bait', ({ pos, rotten }) => { play('tooth_throw', { pos, pitch: rotten ? 0.8 : 1 }); if (rotten) play('rot_in', { pos, vol: 0.4, pitch: 1.3 }); });
  on('tooth:stolen', ({ pos, rotten }) => { if (!rotten) play('tooth_steal', { pos }); });
  on('practice:refill', ({ pos }) => { for (let i = 0; i < 5; i++) play('tooth_in', { pos, delay: i * 0.09, semi: score.note(i), vol: 0.6 }); });
  on('hazard:warn', ({ pos, time = 1 }) => play('whistle', { pos, delay: Math.max(0, time - 0.75) }));
  on('hazard', ({ kind, pos }) => {
    if (kind === 'ring') play('ring', { pos });
    else if (kind === 'spike') play('spike', { pos, offset: 0.06 });
    else if (kind === 'tooth') play('tooth_big', { pos });
    else play('coin_hit', { pos });
  });
  on('prop:break', ({ kind, pos, size = 1, rotten }) => {
    if (rotten) play('rot_crumble', { pos, pitch: 1.2 - clamp(size * 0.1, 0, 0.45), vol: game.boss?.state === 'beaten' ? 0.45 : 1 });       // she is asking something: softly then
    else if (kind === 'coins') play('coin_tower', { pos });
    else { play('tooth_big', { pos, vol: 0.7, pitch: 1.35 - clamp(size * 0.12, 0, 0.5) }); play('hit_stone', { pos }); }
  });
  on('prop:clink', ({ pos, v = 0.5 }) => play('coin_drop', { pos, vol: 0.3 + v * 0.5 }));
  on('maw:fall', ({ pos }) => play('slam_big', { pos, vol: 1.1, pitch: 0.55, lp: 800, send: 0.4 }));       // as big as a house, on the far side of the bed
  // one of the upper ones hangs loose over the arena, and then it does not hang any more
  on('maw:loose', ({ pos, at = pos, time = 1.7 }) => { play('loosen', { pos }); play('plunge', { pos: at, delay: Math.max(0, time - 1.08) }); });
  on('maw:land', ({ pos }) => { play('slam_big', { pos }); play('tooth_big', { pos, vol: 1.2, pitch: 0.6 }); play('rot_crumble', { pos, delay: 0.05 }); duck(0.4, 0.35); });
  // it never comes from where he looks
  on('world:thunder', ({ k = 1 }) => play('thunder', { pan: Math.random() * 1.2 - 0.6, delay: 0.45, vol: 0.55 + clamp(k, 0, 1) * 0.45 }));
  on('maw:tooth', ({ pos }) => { play('tooth_big', { pos, vol: 1.3, pitch: 0.62 }); play('rip', { pos, vol: 0.9, pitch: 0.7 }); });

  // ---------------------------------------------------------------- rot

  on('tooth:rot', ({ pos }) => play('rot_turn', { pos }));
  on('rot:stage', ({ stage = 1 }) => { play('rot_spread', { vol: 0.55 + stage * 0.09, pitch: 1.12 - stage * 0.06 }); trip(0.5 + stage * 0.12); });
  on('rot:wash', () => play('wash'));
  on('boss:sniff', ({ pos }) => play('cry_inhale', { pos, pitch: 1.7, vol: 0.6 }));

  // one of his teeth will not be white much longer: it ticks where it lies, in time with the score and faster and faster. Fetch it, or finish the attack
  function tick() {
    let next = null;
    for (const it of game.teeth?.list || []) if (it.kind === 'tooth' && !it.rotten && !it.fly && it.bad > 0.55 && (!next || it.bad > next.bad)) next = it;
    if (!next) return;
    const left = (1 - next.bad) * game.rot.time, when = score.accentTime(left > 2.6 ? 1 : left > 1.2 ? 2 : 4, 0.03);
    if (when < tickAt + 0.05) return;
    tickAt = when;
    play('rot_tick', { pos: next.pos, when, vol: 0.55 + next.bad * 0.6, pitch: 1.5 - next.bad * 0.6 });
  }

  // the music box in the orchestra has bad teeth too
  const trip = (v) => { audio.stumble(v, score.accentTime(1, 0.03)); tripIn = 9 + Math.random() * 9; };

  // she swallowed a bad one
  function gag(mark, pos) {
    if (mark === 'gulp') { play('gulp', { pos }); trip(1.7); duck(2.6, 0.45); score.hold(2.9); }
    else if (mark === 'choke') { play('cry_choke', { pos }); play('scythe_heavy', { pos, vol: 0.25, pitch: 0.7 }); }
    else if (mark === 'retch') { play('cry_retch', { pos }); play('rot_in', { pos, delay: 0.2, vol: 0.7, pitch: 0.8 }); }
    else if (mark === 'spit') { play('spit', { pos }); play('tooth_land', { pos, delay: 0.35 }); play('coin_drop', { pos, delay: 0.5 }); }
    else if (mark === 'rise') { play('cry_cough', { pos }); play('rustle', { pos, vol: 1.3, delay: 0.2 }); }
  }

  // and spits it back at him. It can go to and fro for a while
  // or takes one of her own
  on('boss:pluck', ({ pos }) => { play('loosen', { pos, pitch: 1.5, vol: 0.7 }); play('tooth_pull', { pos, pitch: 0.72, vol: 1.5, delay: 0.08 }); play('cry_retch', { pos, delay: 0.12, vol: 0.6, pitch: 0.9 }); });
  on('spit:shot', ({ pos }) => { play('spit_back', { pos, offset: 0.33 }); play('cry_retch', { pos, vol: 0.5, pitch: 1.25 }); });
  on('spit:back', ({ pos, n = 0 }) => { play('bat', { pos, pitch: 1 + n * 0.12 }); play('note', { when: score.accentTime(4, 0.02), semi: score.note(3 + n * 2), vol: 0.9 }); act = 1; proud(0.35); });
  on('spit:volley', ({ pos }) => { play('wing_clap', { pos }); duck(0.25, 0.5); });
  on('spit:home', ({ pos }) => { play('splat', { pos, pitch: 1.1 }); play('gulp', { pos, delay: 0.12 }); play('cry_choke', { pos, delay: 0.2 }); trip(1.6); duck(1.4, 0.3); });

  // or he feeds it to her while she screams
  on('boss:choke', ({ pos }) => { play('splat', { pos }); play('gulp', { pos, delay: 0.1 }); play('cry_choke', { pos, delay: 0.25 }); trip(1.8); duck(1.8, 0.2); score.hold(1.8); act = 1; proud(0.4); });

  // a rotten one on the floor, cut at her
  on('tooth:bat', ({ pos }) => play('bat', { pos }));
  on('tooth:splat', ({ pos }) => { play('splat', { pos }); duck(0.25, 0.45); trip(0.8); act = Math.min(1, act + 0.4); proud(0.3); });
  on('tooth:burst', ({ pos }) => play('splat', { pos, vol: 0.55, pitch: 1.25 }));

  // out of a grave that went bad
  on('tooth:dug', ({ pos }) => play('roll_out', { pos, delay: 0.1 }));

  // in the morning the lost ones come home, a step higher each, in major
  on('tooth:home', ({ pos, n = 1 }) => play('tooth_in', { pos, semi: [0, 2, 4, 5, 7, 9, 11, 12, 14, 16][clamp(n - 1, 0, 9)] }));

  // his own stone
  on('grave:rise', ({ pos }) => play('grave', { pos }));

  // ---------------------------------------------------------------- every frame

  function sun(up) {
    if (up && !beds.birds) beds.birds = loop('birds', { fadeIn: 5 });
    if (!up && beds.birds) { beds.birds.stop(1.5); beds.birds = null; }
  }

  function calm() { act = flow = idle = soles = apart = 0; storm = false; humIn = 6; chain = gathered = 0; }

  function update(dt, rdt) {
    if (!audio.ready) return;
    const boss = game.boss, state = game.state, fighting = state === 'fight' && !game.paused, t = audio.now();

    const rot = state === 'title' ? 0 : game.rot?.level ?? 0;
    if (!beds.night) beds.night = loop('amb_night', { fadeIn: 2.5 });
    if (!beds.sleeper) beds.sleeper = loop('amb_sleeper', { fadeIn: 4 });
    // under the pillow the child breathes far above; in the mouth it is all around
    beds.sleeper?.vol(state === 'title' ? 0.9 : phase2() ? 1.25 : state === 'victory' ? 0.5 : 0.6, 0.8);
    beds.night?.vol(state === 'victory' ? 0.35 : phase2() ? 0.5 : 0.85, 0.8);

    const present = boss?.pos && (state === 'fight' || state === 'intro' || state === 'dead') && !game.paused;
    if (present && !beds.wings) beds.wings = loop('wing_loop', { pos: boss.pos, fadeIn: 1 });
    if (beds.wings) {
      if (!present) { beds.wings.stop(0.8); beds.wings = null; }
      else beds.wings.vol(beds.wings.at(boss.pos) * (boss.state === 'kneel' || boss.state === 'beaten' ? 0.1 : phase2() ? 0.75 : 0.55), 0.15);
    }

    // the worse she is inside, the more you hear her breathe. It also tells where she is
    const sore = present && boss.state !== 'dead' ? clamp(((game.rot?.her ?? 0) - 0.25) / 0.6, 0, 1) : 0;
    if (sore > 0.02 && !beds.breath) beds.breath = loop('breath', { pos: boss.pos, fadeIn: 2 });
    if (beds.breath) {
      if (sore <= 0.02) { beds.breath.stop(1); beds.breath = null; }
      else beds.breath.vol(beds.breath.at(boss.pos) * sore * (audio.talking ? 0.15 : boss.state === 'kneel' ? 1.3 : 1), 0.2);
    }

    if ((chainRest -= dt) < 0) chain = 0;
    if ((gatherRest -= dt) < 0) gathered = 0;
    if (dawnIn > 0 && (dawnIn -= rdt) <= 0) sun(true);

    if ((creakIn -= rdt) < 0) { creakIn = 11 + Math.random() * 17; const pan = Math.random() * 1.4 - 0.7; if (Math.random() < rot * 1.2) play('grind', { pan, vol: 0.6 + rot * 0.6 }); else play('creak', { pan, vol: phase2() ? 0.4 : 1 }); }
    if (fighting && phase2() && (chatterIn -= dt) < 0) { chatterIn = 3.5 + Math.random() * 5; if (boss.state === 'neutral') play('chatter', { pos: boss.pos }); }

    // stay away from her and she hums to herself. Come near and she stops, as one does
    humIn -= dt;
    const gap = fighting && boss?.pos && game.player ? boss.pos.distanceTo(game.player.pos) : 0;
    if (gap > 8) apart += dt; else if (gap < 6) apart = 0;
    if (hum && apart === 0) { hum.stop(0.15); hum = null; }
    if (apart > 2.2 && humIn < 0 && !phase2() && boss.state === 'neutral' && !audio.talking) { humIn = 15; hum = play('cry_hum', { pos: boss.pos, vol: 0.9 }); }

    // the orchestra follows the hands of the player, not the clock
    act = Math.max(0, act - dt * 0.16);
    const left = game.bossLeft?.() ?? 1, hp = (game.player?.hp ?? 100) / (game.player?.maxHp || 100);
    score.setTarget(fighting ? 0.28 + act * 0.6 + (1 - left) * 0.16 + (phase2() ? 0.12 : 0) : 0.2);

    if ((idle += dt) > 5) flow = Math.max(0, flow - dt * 0.06);      // standing about is not an art
    score.flow(fighting ? flow : 0);
    // her last storm, and again for the last few blows
    score.storm(!fighting || !phase2() ? 0 : storm ? 1 : left < 0.12 && left > 0 ? 0.8 : 0);

    // hardly any teeth left: the score thins out and the heart keeps time with it
    const thin = fighting && !practice() && hp > 0 ? clamp((0.36 - hp) / 0.26, 0, 1) : 0;
    score.thinOut(thin);
    audio.sour(rot);
    audio.hoarse(state === 'title' ? 0 : game.rot?.her ?? 0);
    // flies: more of them the worse it gets, and louder where one of his bad teeth lies. The morning sends them away
    if (rot > 0.08 && !beds.flies) beds.flies = loop('flies', { fadeIn: 1.5 });
    if (beds.flies) {
      if (rot < 0.03) { beds.flies.stop(1.2); beds.flies = null; }
      else {
        const worn = (game.teeth?.row || []).filter((k) => k === 'rot').length;       // they follow him about when he wears bad ones
        let near = Math.max(1, 6 - worn * 2);
        for (const it of game.teeth?.list || []) if (it.rotten && it.kind === 'tooth') near = Math.min(near, it.pos.distanceTo(game.player.pos));
        beds.flies.vol(Math.min(1, 0.25 + rot * 0.6 + (1 - near / 6) * 0.6), 0.4);
      }
    }
    if (fighting && boss?.hp > 0) tick();
    if (rot > 0.35 && !game.paused && (tripIn -= dt * (boss?.state === 'beaten' ? 2.4 : 1)) < 0) trip(0.35 + rot * 0.6);
    if (thin > 0 && t > beatAt) {
      const b = score.beat(), len = b.beatLen * (hp <= 0.11 ? 1.5 : hp <= 0.21 ? 2 : 3);
      const when = score.accentTime(1, 0.04);
      play('heart', { when, vol: 0.45 + thin * 0.35 });
      beatAt = when + len - 0.06;
    }
  }

  return { update, reset() { calm(); hush(); falls.splice(0).forEach((v) => v?.stop?.(0.05)); sun(false); dawnIn = 0; beatAt = tickAt = 0; chatterIn = 5; } };
}
