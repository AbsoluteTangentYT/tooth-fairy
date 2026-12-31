import * as THREE from 'three';

// The Milk Knight. His health is his teeth (20), his courage is his stamina, his weapon is hers: silver.
// Everything here is about answering the hands of the player at once: input is buffered, early mistakes can be
// cancelled, late ones cannot.

const TAU = Math.PI * 2;
const wrap = a => ((a + Math.PI) % TAU + TAU) % TAU - Math.PI;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

const MAX_TEETH = 20, MAX_STAMINA = 100, MAX_COINS = 9, MAX_FLASKS = 4, SILVER_COST = 3, FLASK_TEETH = 7;
const WALK = 2.3, RUN = 5.6, SPRINT = 8.3, DRINK = 1.9;

// seconds from the start of the move.  next: a new attack may follow   cancel: dodge/parry may interrupt   walk: legs are free again
const ATTACKS = {
  light1: { wind: .16, act: .11, rec: .35, next: .33, cancel: .30, walk: .47, stam: 11, dmg: 22, posture: 6, reach: 2.9, arc: 150, step: .7, chase: 1.9, chain: 'light2', side: 1 },
  light2: { wind: .15, act: .11, rec: .36, next: .33, cancel: .30, walk: .47, stam: 11, dmg: 22, posture: 6, reach: 2.9, arc: 150, step: .7, chase: 1.7, chain: 'light3', side: -1 },
  light3: { wind: .18, act: .11, rec: .38, next: .37, cancel: .33, walk: .52, stam: 12, dmg: 27, posture: 8, reach: 3.0, arc: 140, step: .8, chase: 1.7, chain: 'light4', side: 1 },
  light4: { wind: .28, act: .13, rec: .47, next: .62, cancel: .52, walk: .70, stam: 16, dmg: 46, posture: 16, reach: 3.1, arc: 100, step: 1.1, chase: 2.2, chain: 'light1', side: 0, big: true },
  heavy: { wind: .03, act: .14, rec: .55, next: .52, cancel: .42, walk: .60, stam: 0, dmg: 50, posture: 20, reach: 3.3, arc: 120, step: 1.3, chase: 2.6, chain: 'light2', side: 0, big: true },
  runAttack: { wind: .22, act: .16, rec: .42, next: .54, cancel: .48, walk: .62, stam: 15, dmg: 40, posture: 14, reach: 3.1, arc: 110, step: 2.6, chase: 3.8, chain: 'light2', side: 0, big: true },
  rollAttack: { wind: .12, act: .12, rec: .34, next: .33, cancel: .31, walk: .46, stam: 11, dmg: 28, posture: 9, reach: 3.2, arc: 80, step: 1.1, chase: 2.2, chain: 'light2', side: 0 },
  silver: { wind: .46, act: .16, rec: .58, next: .86, cancel: .82, walk: .95, stam: 0, dmg: 140, posture: 55, reach: 3.7, arc: 200, step: 3.2, chase: 8.5, chain: 'light1', side: 0, big: true, inv: .80 },
  riposte: { wind: .34, act: .12, rec: .66, next: .86, cancel: .80, walk: .92, stam: 0, dmg: 260, posture: 0, reach: 5.0, arc: 220, step: .4, chase: 4.0, chain: 'light1', side: 0, big: true, inv: 1.12 },
};
const CHARGE_MIN = .32, CHARGE_FULL = .85, CHARGE_HOLD = 1.35, HOLD_HEAVY = .27;
const ROLL = { dur: .60, iFrom: .0, iTo: .40, stam: 17, v0: 11.5, v1: 3.2 };
const BACKSTEP = { dur: .46, iTo: .27, stam: 12, v0: 11, v1: 1.2 };
const PARRY = { dur: .46, from: .0, to: .21, stam: 7 };
const PERFECT = .22;             // a dodge this fresh when the blade arrives is a perfect one
const LOCO = { idle: 1, walk: 1, run: 1, sprint: 1 };

export function createPlayer(G) {
  const fwd = new THREE.Vector3(), tmp = new THREE.Vector3(), hitPos = new THREE.Vector3();
  const wish = new THREE.Vector3(), knock = new THREE.Vector3(), moveDir = new THREE.Vector3();
  const bladeA = new THREE.Vector3(), bladeB = new THREE.Vector3();

  const P = {
    pos: new THREE.Vector3(0, 0, 9), vel: new THREE.Vector3(), yaw: Math.PI, radius: .45, height: 1.85,
    teeth: MAX_TEETH, maxTeeth: MAX_TEETH, stamina: MAX_STAMINA, maxStamina: MAX_STAMINA,
    coins: 0, maxCoins: MAX_COINS, silverCost: SILVER_COST, flasks: MAX_FLASKS, maxFlasks: MAX_FLASKS,
    state: 'idle', stateT: 0, dur: 0, alive: true, lockOn: true, iframes: false, parrying: false,
    charge: 0, edge: 0, weaponActive: false, grabPoint: null, drinking: false,
    get canSilver() { return P.coins >= SILVER_COST; },
    // what he has been doing lately (0..1ish, fades in a few seconds): the fairy reads this
    habits: { roll: 0, attack: 0, parry: 0, heal: 0, flee: 0 },
    takeHit, gainTooth, gainCoin, release, update, reset,
  };

  let buf = null, bufT = 0, regenWait = 0, hitInv = 0, stepDist = 0, stepFoot = 0, heldFor = 0;
  let stepSpeed = 0, swingDone = false, swungAt = false, rollYaw = 0, rewarded = false, healed = false, combo = null, comboT = 0;
  let riposted = false, sprintLock = false, armed = false, chargeRung = false, glow = -1, teethShown = -1, mercy = 0, grabT = 0;
  let sprintHold = 0, lastTired = -9, high = false, fallV = 0;

  const boss = () => (G.boss && G.boss.pos && G.boss.alive !== false ? G.boss : null);
  const distToBoss = () => { const b = boss(); return b ? Math.hypot(b.pos.x - P.pos.x, b.pos.z - P.pos.z) : 1e9; };
  const yawToBoss = () => { const b = boss(); return b ? Math.atan2(b.pos.x - P.pos.x, b.pos.z - P.pos.z) : P.yaw; };
  const anim = (name, a, fade) => { G.hero?.play?.(name, a ? { windup: a.wind, active: a.act, recovery: a.rec, fade } : { fade }); };

  function set(state, dur = 0) { P.state = state; P.stateT = 0; P.dur = dur; }
  function turnTo(yaw, rate, dt) { const d = wrap(yaw - P.yaw); P.yaw = wrap(P.yaw + clamp(d, -rate * dt, rate * dt)); }
  function facing(out, yaw = P.yaw) { return out.set(Math.sin(yaw), 0, Math.cos(yaw)); }
  // a jolt through the body, thrown the way the blow went
  function jolt(d, k) { const sn = Math.sin(P.yaw), cs = Math.cos(P.yaw); G.hero?.impulse?.(d.x * cs - d.z * sn, d.x * sn + d.z * cs, k); }

  function spend(n) {
    if (P.stamina <= 0.5) {
      if (G.time - lastTired > .5) { lastTired = G.time; G.emit('player:noStamina', { pos: P.pos }); }
      return false;
    }
    P.stamina -= n;
    regenWait = .38;
    if (P.stamina <= 0) { P.stamina = 0; regenWait = .75; }
    return true;
  }

  // ------------------------------------------------------------------ starting things
  function goLoco() { set('idle'); G.hero?.stop?.(.14); }

  function startRoll(dir) {
    const moving = dir.lengthSq() > .02;
    if (!spend(moving ? ROLL.stam : BACKSTEP.stam)) return false;
    rewarded = false; armed = false;
    G.hero?.hold?.(false);
    P.habits.roll += .34;
    if (moving) {
      rollYaw = Math.atan2(dir.x, dir.z);
      P.yaw = rollYaw;
      set('roll', ROLL.dur);
      G.hero?.play?.('roll', { windup: .06, active: .34, recovery: .20, fade: .05 });
    } else {
      const b = P.lockOn && boss();
      if (b) P.yaw = yawToBoss();
      rollYaw = wrap(P.yaw + Math.PI);
      set('backstep', BACKSTEP.dur);
      G.hero?.play?.('backstep', { windup: .04, active: .24, recovery: .18, fade: .05 });
    }
    P.iframes = true;
    G.emit('player:roll', { pos: P.pos, dir: facing(tmp, rollYaw).clone(), back: !moving });
    return true;
  }

  function startAttack(name, fade = .07) {
    const A = ATTACKS[name];
    if (A.stam && !spend(A.stam)) return false;
    set(name, A.wind + A.act + A.rec);
    swingDone = false; swungAt = false; stepSpeed = -1;
    combo = A.chain; comboT = .55;
    P.habits.attack += .22;
    aimAtOnce();
    anim(name, A, fade);
    return true;
  }
  // the first frame of an attack already points where the player means
  function aimAtOnce() {
    const b = boss();
    if (P.lockOn && b) { P.yaw = wrap(P.yaw + clamp(wrap(yawToBoss() - P.yaw), -1.2, 1.2)); return; }
    if (wish.lengthSq() > .05) P.yaw = Math.atan2(wish.x, wish.z);
    if (b && distToBoss() < 6) {
      const d = wrap(yawToBoss() - P.yaw);
      if (Math.abs(d) < 1.0) P.yaw = wrap(P.yaw + d * .85);
    }
  }

  function startCharge() {
    if (!spend(18)) return false;
    set('heavyCharge'); P.charge = 0; chargeRung = false;
    aimAtOnce();
    G.hero?.play?.('heavy', { windup: CHARGE_MIN, active: ATTACKS.heavy.act, recovery: ATTACKS.heavy.rec, fade: .09 });
    G.hero?.hold?.(true);
    G.emit('player:charge', { level: 0, pos: P.pos });
    return true;
  }
  function releaseCharge() {
    const A = ATTACKS.heavy, c = P.charge;
    set('heavy', A.wind + A.act + A.rec);
    P.charge = c;
    swingDone = false; swungAt = false; stepSpeed = -1; combo = A.chain; comboT = .5;
    P.habits.attack += .3;
    aimAtOnce();
    G.hero?.hold?.(false);
  }

  function startSilver() {
    if (P.coins < SILVER_COST) { G.emit('player:noCoins', { have: P.coins, need: SILVER_COST, pos: P.pos }); return false; }
    P.coins -= SILVER_COST; high = false; fallV = 0;
    startAttack('silver', .08);
    P.iframes = true;
    G.emit('player:silver', { pos: P.pos, dir: facing(tmp).clone(), coinsLeft: P.coins });
    return true;
  }

  function startParry() {
    if (!spend(PARRY.stam)) return false;
    set('parry', PARRY.dur);
    P.parrying = true;
    P.habits.parry += .4;
    if (P.lockOn && boss()) P.yaw = yawToBoss();
    else if (boss() && distToBoss() < 7) P.yaw = wrap(P.yaw + clamp(wrap(yawToBoss() - P.yaw), -1.6, 1.6));
    G.hero?.play?.('parry', { windup: .04, active: .17, recovery: .25, fade: .03 });
    G.emit('player:parryStart', { pos: P.pos });
    return true;
  }

  function startHeal() {
    if (P.flasks <= 0) { G.emit('player:flaskEmpty', { pos: P.pos }); return false; }
    set('heal', 1.12); healed = false; P.drinking = true;
    P.habits.heal += .8;
    G.hero?.play?.('heal', { windup: .30, active: .36, recovery: .46, fade: .1 });
    G.emit('player:healStart', { pos: P.pos });
    return true;
  }

  function canRiposte() {
    const b = boss();
    if (!b || !b.staggered || riposted) return false;
    return distToBoss() < 4.6 && Math.abs(wrap(yawToBoss() - P.yaw)) < 1.9;
  }

  // ------------------------------------------------------------------ what may interrupt what
  function allowed(a) {
    const s = P.state, t = P.stateT;
    if (LOCO[s]) return true;
    const A = ATTACKS[s];
    if (A) {
      if (P.pos.y > .3) return false;                              // nothing to push off from up there
      if (a === 'dodge') return (t < A.wind * .55 && !A.inv) || t >= A.cancel;
      if (a === 'parry') return (t < A.wind * .4 && !A.inv) || t >= A.cancel;
      if (a === 'heal') return t >= A.walk;
      return t >= A.next;
    }
    switch (s) {
      case 'roll': return a === 'dodge' ? t >= .47 : a === 'light' || a === 'heavy' || a === 'silver' ? t >= .37 : t >= .43;
      case 'backstep': return a === 'dodge' ? t >= .36 : t >= .27;
      case 'parry': return a === 'dodge' ? t >= .26 : t >= .36;
      case 'parrySuccess': return t >= .06;
      case 'heavyCharge': return a === 'dodge' || a === 'parry';
      case 'heal': return a === 'dodge' ? t < .30 || t >= .72 : t >= .92;
      case 'hurt': return a === 'dodge' ? t >= .26 : t >= .36;
      case 'knockdown': return a === 'dodge' && t >= .62;
      case 'getup': return t >= (a === 'dodge' ? .16 : .34);
    }
    return false;
  }

  function begin(a) {
    if (a !== 'heavy') { P.charge = 0; }
    switch (a) {
      case 'dodge': return startRoll(wish);
      case 'parry': return startParry();
      case 'heal': return startHeal();
      case 'silver': return startSilver();
      case 'heavy': return canRiposte() ? riposte() : startCharge();
      case 'light': {
        if (canRiposte()) return riposte();
        if (P.state === 'roll' || P.state === 'backstep') return startAttack('rollAttack');
        if (P.state === 'sprint' || (Math.hypot(P.vel.x, P.vel.z) > 6.6 && LOCO[P.state])) return startAttack('runAttack');
        armed = true;                                  // still holding at the end of the windup = he wants the heavy one
        return startAttack(comboT > 0 && combo ? combo : 'light1');
      }
    }
    return false;
  }
  function riposte() {
    riposted = true; armed = false;
    startAttack('riposte', .06);
    P.yaw = yawToBoss();
    P.iframes = true;
    return true;
  }

  // ------------------------------------------------------------------ he is hit
  function takeHit(h) {
    if (!P.alive || G.state !== 'fight') return 'immune';
    const s = P.state;
    if (s === 'grabbed') return 'immune';
    const from = h.dir ? tmp.copy(h.dir).setY(0) : tmp.set(P.pos.x - (G.boss?.pos?.x || 0), 0, P.pos.z - (G.boss?.pos?.z || 0));
    if (from.lengthSq() < 1e-6) facing(from).negate();
    from.normalize();
    // where it came from: a hook that drags him in still comes from her
    const src = h.kind !== 'projectile' && h.kind !== 'aoe' && h.attacker?.pos;
    const srcYaw = src ? Math.atan2(src.x - P.pos.x, src.z - P.pos.z) : Math.atan2(-from.x, -from.z);

    {
      if (P.iframes && (s === 'roll' || s === 'backstep')) {
        if (!rewarded) {
          rewarded = true;
          const perfect = P.stateT <= PERFECT;
          if (perfect) {
            P.stamina = Math.min(MAX_STAMINA, P.stamina + 26); regenWait = 0;
            P.edge = 1.5;
            G.emit('player:perfectDodge', { pos: P.pos, move: h.move });
          }
          G.emit('player:dodge', { pos: P.pos, perfect, move: h.move });
        }
        return 'dodged';
      }
      if (P.iframes || hitInv > 0) return 'immune';
      if (P.parrying && h.parryable && !h.unblockable) {
        if (Math.abs(wrap(srcYaw - P.yaw)) < 1.9) return parried(h, facing(from, srcYaw).negate());
      }
    }

    if (h.grab || (h.kind === 'grab' && !h.dmg)) {
      set('grabbed'); grabT = 0; P.grabPoint = null; P.vel.set(0, 0, 0);
      clearAction();
      G.hero?.play?.('grabbed', { fade: .1 });
      G.emit('player:grabbed', { pos: P.pos, move: h.move });
      return 'hit';
    }

    // wind: it moves him, it does not hurt him
    if (!h.dmg) {
      clearAction();
      knock.copy(from).multiplyScalar(h.knock ?? 6);
      set('hurt', .5); P.yaw = srcYaw;
      G.hero?.play?.('stagger', { windup: .06, active: .14, recovery: .32, fade: .05 });
      G.emit('player:pushed', { pos: P.pos, dir: from.clone(), move: h.move });
      return 'hit';
    }

    const dir = from.clone(), at = P.pos.clone().setY(1.15);
    const dmg = loseTeeth(h.dmg, at, dir), dead = P.teeth <= 0;
    const down = !dead && (h.down || h.kind === 'heavy' || h.dmg >= 6);
    clearAction();
    P.grabPoint = null; P.pos.y = 0;
    knock.copy(from).multiplyScalar((h.knock ?? (down ? 9 : 5)) * (h.pull ? -1 : 1));
    G.hero?.flash?.(0xff5a78, .16);
    if (dead) {
      P.alive = false; P.iframes = false;
      set('death', 3);
      knock.multiplyScalar(.8);
      P.yaw = srcYaw;
      G.hero?.play?.('death', { windup: .2, active: .9, recovery: 99, fade: .06 });
      G.emit('player:hit', { dmg, pos: at, dir, kind: h.kind, move: h.move, teethLeft: 0, dead: true });
      G.emit('player:death', { pos: P.pos.clone(), move: h.move });
      return 'dead';
    }
    if (down) {
      P.yaw = srcYaw;
      knockDown();
    } else {
      set('hurt', .44); hitInv = .75;
      G.hero?.play?.('flinch', { windup: .04, active: .12, recovery: .28, fade: .03 });
      jolt(from, .5 + h.dmg * .08);
    }
    G.emit('player:hit', { dmg, pos: at, dir, kind: h.kind, move: h.move, teethLeft: P.teeth, down });
    return 'hit';
  }

  function parried(h, from) {
    set('parrySuccess', .34);
    P.parrying = false; hitInv = .45; P.edge = 1.2;
    P.stamina = Math.min(MAX_STAMINA, P.stamina + 22); regenWait = 0;
    knock.copy(from).multiplyScalar(h.kind === 'heavy' || h.dmg >= 5 ? 5 : 3);
    G.hero?.play?.('parry', { windup: .02, active: .08, recovery: .24, fade: .02 });
    G.hero?.flash?.(0xfff0c0, .12);
    jolt(from, .4);
    const at = P.pos.clone(); at.y = 1.35; at.addScaledVector(from, -.8);
    G.emit('player:parry', { pos: at, dir: from.clone().negate(), move: h.move });
    gainCoin(1, at);
    return 'parried';
  }

  function knockDown() {
    set('knockdown', .92); hitInv = 1.9;
    G.hero?.play?.('knockdown', { windup: .06, active: .42, recovery: .44, fade: .04 });
  }
  function loseTeeth(n, at, dir) {
    n = Math.max(0, Math.round(n));
    n = Math.min(n, G.practice ? P.teeth - 1 : P.teeth);
    P.teeth -= n;
    if (n > 0) {
      if (G.pickups?.dropTeeth) G.pickups.dropTeeth(at, n, dir);
      else if (G.pickups?.dropTooth) for (let i = 0; i < n; i++) G.pickups.dropTooth(at, dir);
    }
    if (G.practice && P.teeth <= 4) mercy = 1.6;
    return n;
  }

  // the pliers let go: she throws him, and some teeth fly after him
  function release({ dmg = 0, dir, knock: k = 10, move = 'snatch' } = {}) {
    if (P.state !== 'grabbed') return 'immune';
    P.grabPoint = null;
    const d = dir ? dir.clone().setY(0).normalize() : facing(new THREE.Vector3(), P.yaw + Math.PI);
    const at = P.pos.clone(); at.y += 1.5;
    const n = loseTeeth(dmg, at, d), dead = P.teeth <= 0;
    knock.copy(d).multiplyScalar(k);
    G.hero?.flash?.(0xff5a78, .2);
    if (n) G.emit('player:hit', { dmg: n, pos: at, dir: d, kind: 'grab', move, teethLeft: P.teeth, dead, down: !dead });
    if (dead) {
      P.alive = false; set('death', 3);
      G.hero?.play?.('death', { windup: .2, active: .9, recovery: 99, fade: .1 });
      G.emit('player:death', { pos: P.pos.clone(), move });
      return 'dead';
    }
    knockDown();
    return 'hit';
  }

  function clearAction() {
    P.parrying = false; P.weaponActive = false; P.charge = 0; P.iframes = false; P.drinking = false; armed = false; buf = null; combo = null; comboT = 0;
    G.hero?.hold?.(false);
  }

  function gainTooth(n = 1) {
    const was = P.teeth;
    P.teeth = Math.min(MAX_TEETH, P.teeth + n);
    return P.teeth - was;
  }
  function gainCoin(n = 1, pos = P.pos) {
    const was = P.coins;
    P.coins = Math.min(MAX_COINS, P.coins + n);
    if (P.coins > was) {
      G.emit('coin:gain', { pos, total: P.coins });
      if (was < SILVER_COST && P.coins >= SILVER_COST) G.emit('player:silverReady', { pos: P.pos });
    }
    return P.coins - was;
  }

  // ------------------------------------------------------------------ his blade
  function testSwing(A, name) {
    const b = boss();
    if (!b || swingDone) return;
    const list = b.hurt || b.hurtSpheres?.();
    if (!list) return;
    const top = A.big ? 3.7 : 3.05, half = A.arc * Math.PI / 360;
    let best = null, bestScore = 1e9;
    for (const s of list) {
      const dx = s.pos.x - P.pos.x, dz = s.pos.z - P.pos.z, d = Math.hypot(dx, dz);
      if (d - s.r > A.reach || s.pos.y - s.r - P.pos.y > top) continue;
      const spread = d > s.r ? Math.asin(clamp(s.r / d, 0, 1)) : Math.PI;
      if (Math.abs(wrap(Math.atan2(dx, dz) - P.yaw)) - spread > half) continue;
      const score = d - s.r + (s.part === 'head' ? -.8 : 0) + (s.part === 'wingL' || s.part === 'wingR' ? .5 : 0);
      if (score < bestScore) { bestScore = score; best = s; }
    }
    if (!best) return;
    swingDone = true;

    // the point on her where the steel arrives
    if (G.hero?.getBlade) { G.hero.getBlade(bladeA, bladeB); hitPos.copy(bladeA).lerp(bladeB, .75); }
    else facing(hitPos).multiplyScalar(1.6).add(P.pos).setY(1.4);
    tmp.copy(hitPos).sub(best.pos);
    const l = tmp.length() || 1;
    hitPos.copy(best.pos).addScaledVector(tmp, Math.min(1, best.r * .9 / l));
    hitPos.y = clamp(hitPos.y, .4, 3.6 + P.pos.y);

    const c = name === 'heavy' ? P.charge : 0;
    let dmg = A.dmg * (1 + c * 1.1), posture = A.posture * (1 + c * 1.2);
    const edge = P.edge > 0 && name !== 'silver' && name !== 'riposte';
    if (edge) { dmg *= 1.3; posture *= 1.6; P.edge = 0; }
    const kind = name === 'silver' ? 'silver' : name === 'riposte' ? 'riposte' : A.big ? 'heavy' : 'light';
    facing(fwd);
    const dir = tmp.copy(fwd);
    if (A.side) { dir.x += Math.cos(P.yaw) * A.side * .8; dir.z -= Math.sin(P.yaw) * A.side * .8; }
    dir.normalize();
    const point = hitPos.clone();
    const r = b.takeHit?.({ dmg: Math.round(dmg), posture: Math.round(posture), kind, move: name, point, pos: point, dir: dir.clone(), charge: c, edge });
    G.emit('player:strike', { kind, move: name, dmg: r?.dmg ?? Math.round(dmg), pos: point, dir: dir.clone(), edge, charge: c, part: best.part });
    // hitting her gives some breath back
    P.stamina = Math.min(MAX_STAMINA, P.stamina + (A.big ? 5 : 3));
    if (name === 'silver') G.emit('player:silverHit', { pos: point, dir: dir.clone() });
  }

  function runAttack(A, dt) {
    const t = P.stateT, name = P.state, b = boss();
    // turn with her while winding up, never once the blade is out
    if (t < A.wind) {
      if (P.lockOn && b) { if (distToBoss() > .4) turnTo(yawToBoss(), name === 'silver' ? 14 : 11, dt); }
      else if (wish.lengthSq() > .05) turnTo(Math.atan2(wish.x, wish.z), 7, dt);
    }
    // the step into the blow reaches for her, but no further than she is
    const s0 = A.wind * .35, s1 = A.wind + A.act * .55;
    if (t >= s0 && t < s1) {
      if (stepSpeed < 0) {
        let d = A.step;
        if (b) {
          const gap = distToBoss() - (b.radius ?? 1) - 1.25;
          if (Math.abs(wrap(yawToBoss() - P.yaw)) < .9) d = clamp(gap, gap < 0 ? 0 : .15, gap < A.chase + 1.2 ? A.chase : A.step);
        }
        stepSpeed = d / (s1 - s0);
      }
      facing(fwd).multiplyScalar(stepSpeed);
      P.vel.x = fwd.x; P.vel.z = fwd.z;
    } else brake(18, dt);

    P.weaponActive = t >= A.wind && t < A.wind + A.act;
    if (t >= A.wind && !swungAt) {
      swungAt = true;
      facing(fwd);
      G.emit('player:swing', { kind: name, pos: P.pos.clone().addScaledVector(fwd, 1.2).setY(1.3), dir: fwd.clone(), side: A.side, big: !!A.big, charge: P.charge, dur: A.act });
    }
    if (P.weaponActive || (t >= A.wind && t < A.wind + A.act + .03)) testSwing(A, name);
    if (A.inv) P.iframes = t < A.inv;
    if (name === 'silver') { leap(t, A, b, dt); if (high && P.pos.y > .05) { P.iframes = true; return; } }

    if (t >= P.dur || (t >= A.walk && wish.lengthSq() > .05)) { P.charge = 0; P.pos.y = 0; P.iframes = false; goLoco(); }
  }

  // the silver leap. When she is up in the sky it goes all the way up to her
  function leap(t, A, b, dt) {
    const hop = t < A.wind + .06 ? Math.sin(clamp((t - .12) / (A.wind - .08), 0, 1) * Math.PI) * 1.35 : 0;
    const k = clamp((t - .10) / (A.wind - .12), 0, 1), up = b && b.hoverY > 2 && t < A.wind + A.act && !swingDone ? Math.max(0, b.hoverY - .9) * k * k * (3 - 2 * k) : 0;
    if (up > hop) high = true;
    if (!high) { P.pos.y = hop; return; }
    if (up >= P.pos.y) { P.pos.y = up; fallV = 0; return; }
    fall(dt);
    if (b && P.pos.y > 0 && distToBoss() < 2.7) { facing(fwd); P.vel.x = -fwd.x * 4; P.vel.z = -fwd.z * 4; }      // off her, to land in front of her
  }
  function fall(dt) { fallV += 34 * dt; P.pos.y = Math.max(0, P.pos.y - fallV * dt); }

  function brake(k, dt) { const f = Math.exp(-k * dt); P.vel.x *= f; P.vel.z *= f; }

  // ------------------------------------------------------------------ every frame
  function update(dt, raw) {
    if (dt <= 0) return;
    const input = G.input, h = G.hero, fight = G.state === 'fight';
    P.stateT += dt;
    hitInv = Math.max(0, hitInv - dt);
    P.edge = Math.max(0, P.edge - dt);
    comboT = Math.max(0, comboT - (LOCO[P.state] ? dt : 0));
    for (const k in P.habits) P.habits[k] = Math.min(1.5, P.habits[k]) * Math.exp(-dt / 4.5);
    if (!boss()?.staggered) riposted = false;

    // where the player wants to go, in the world
    wish.set(0, 0, 0);
    if (fight && P.alive && input) {
      const f = G.cam?.forward, r = G.cam?.right;
      if (f && r) wish.set(f.x * input.move.y + r.x * input.move.x, 0, f.z * input.move.y + r.z * input.move.x);
      if (wish.lengthSq() > 1) wish.normalize();
    }

    if (fight && P.alive && input) {
      for (const a of ['light', 'heavy', 'parry', 'heal', 'silver', 'dodge']) if (input.pressed(a)) { buf = a; bufT = a === 'dodge' ? .36 : .30; }
      if (input.pressed('lock')) { P.lockOn = !P.lockOn; G.emit('player:lock', { on: P.lockOn }); }
      sprintHold = input.held('dodge') ? sprintHold + dt : 0;
      if (input.pressed('sprint') && input.device === 'pad') sprintLock = !sprintLock;      // L3 toggles
      heldFor = input.held('light') || input.held('heavy') ? heldFor + dt : 0;
    } else { buf = null; }

    if (buf) {
      bufT -= raw ?? dt;
      if (allowed(buf)) { const a = buf; buf = null; begin(a); }
      else if (bufT <= 0) buf = null;
    }

    const s = P.state, A = ATTACKS[s];
    if (A) {
      // a held light attack becomes the charged one, so nobody has to learn a second button
      if (armed && s.startsWith('light') && P.stateT >= A.wind - .02 && !swungAt) {
        if (!input?.held('light')) { armed = false; h?.hold?.(false); runAttack(A, dt); }
        else if (heldFor < HOLD_HEAVY) { P.stateT = A.wind - .02; h?.hold?.(true); runAttack(A, dt); }      // a slow finger is not a decision yet
        else {
          armed = false;
          set('heavyCharge'); P.stateT = CHARGE_MIN * .6; P.charge = 0; chargeRung = false;
          h?.play?.('heavy', { windup: CHARGE_MIN * .5, active: ATTACKS.heavy.act, recovery: ATTACKS.heavy.rec, fade: .1 });
          h?.hold?.(true);
          G.emit('player:charge', { level: 0, pos: P.pos });
        }
      } else runAttack(A, dt);
    } else if (LOCO[s]) locomotion(dt, fight);
    else other(dt, s, input);
    if (s === 'victory' && P.pos.y > 0) fall(dt);                  // the last blow may have been struck in the sky

    // stamina
    if (regenWait > 0) regenWait -= dt;
    else if (P.state !== 'sprint') P.stamina = Math.min(MAX_STAMINA, P.stamina + (P.state === 'heal' ? 24 : LOCO[P.state] ? 46 : 34) * dt);

    // practice: he never runs out of teeth
    if (mercy > 0 && (mercy -= dt) <= 0) { P.teeth = Math.max(P.teeth, 12); G.emit('player:heal', { amount: 8, pos: P.pos, mercy: true }); }

    // push from blows
    if (knock.lengthSq() > .0004) { P.pos.addScaledVector(knock, dt); knock.multiplyScalar(Math.exp(-6.5 * dt)); }
    if (P.state !== 'grabbed') { P.pos.x += P.vel.x * dt; P.pos.z += P.vel.z * dt; }
    collide(dt);
    steps(dt);
    dress(h);
  }

  function locomotion(dt, fight) {
    const b = boss(), want = wish.length();
    const sprinting = fight && want > .3 && P.stamina > 0 && (sprintHold > .12 || sprintLock || (G.input?.device !== 'pad' && G.input?.held('sprint')));
    if (want < .3 || P.stamina <= 0) sprintLock = false;
    let speed = 0, state = 'idle';
    if (want > .05) {
      if (sprinting) { speed = SPRINT; state = 'sprint'; P.stamina = Math.max(0, P.stamina - 11 * dt); if (P.stamina <= 0) regenWait = .7; }
      else if (want < .55) { speed = WALK * clamp(want / .5, .5, 1); state = 'walk'; }
      else { speed = RUN * (P.lockOn && b ? .95 : 1); state = 'run'; }
    }
    if (state !== P.state) { P.state = state; }
    if (want > .05) moveDir.copy(wish).normalize();
    const k = want > .05 ? 13 : 16;
    P.vel.x = damp(P.vel.x, want > .05 ? moveDir.x * speed : 0, k, dt);
    P.vel.z = damp(P.vel.z, want > .05 ? moveDir.z * speed : 0, k, dt);
    if (P.lockOn && b && fight && !sprinting) turnTo(yawToBoss(), 12, dt);
    else if (want > .05) turnTo(Math.atan2(moveDir.x, moveDir.z), sprinting ? 9 : 13, dt);
    // running away is a choice she notices
    if (b && want > .05) {
      const away = -Math.cos(wrap(Math.atan2(moveDir.x, moveDir.z) - yawToBoss()));
      if (away > .5 && distToBoss() > 7) P.habits.flee += dt * .5;
    }
  }

  function other(dt, s, input) {
    const t = P.stateT;
    switch (s) {
      case 'roll': case 'backstep': {
        const R = s === 'roll' ? ROLL : BACKSTEP;
        // the direction may still be corrected in the first moments
        if (s === 'roll' && t < .07 && wish.lengthSq() > .1) { rollYaw = Math.atan2(wish.x, wish.z); P.yaw = rollYaw; }
        const p = clamp(t / R.dur, 0, 1), v = R.v1 + (R.v0 - R.v1) * Math.pow(1 - p, 1.15);
        facing(fwd, rollYaw).multiplyScalar(v);
        P.vel.x = fwd.x; P.vel.z = fwd.z;
        P.iframes = t < R.iTo;
        if (t >= R.dur || (t >= R.dur - .08 && wish.lengthSq() > .05)) { P.iframes = false; goLoco(); }
        break;
      }
      case 'heavyCharge': {
        brake(14, dt);
        const b = boss();
        if (P.lockOn && b) turnTo(yawToBoss(), 8, dt); else if (wish.lengthSq() > .05) turnTo(Math.atan2(wish.x, wish.z), 6, dt);
        if (wish.lengthSq() > .05) { P.vel.x += wish.x * 14 * dt; P.vel.z += wish.z * 14 * dt; }
        P.charge = clamp((t - CHARGE_MIN) / CHARGE_FULL, 0, 1);
        regenWait = Math.max(regenWait, .2);
        if (P.charge >= 1 && !chargeRung) { chargeRung = true; G.emit('player:charge', { level: 1, pos: P.pos }); G.rumble?.(.2, .5, 90); }
        const held = input?.held('light') || input?.held('heavy');
        if (t >= CHARGE_MIN && (!held || t > CHARGE_MIN + CHARGE_FULL + CHARGE_HOLD)) releaseCharge();
        break;
      }
      case 'parry':
        brake(16, dt);
        P.parrying = t >= PARRY.from && t <= PARRY.to;
        if (t >= PARRY.dur) { P.parrying = false; G.emit('player:parryWhiff', { pos: P.pos }); goLoco(); }
        break;
      case 'parrySuccess':
        brake(14, dt);
        if (t >= P.dur || (t > .16 && wish.lengthSq() > .05)) goLoco();
        break;
      case 'heal': {
        P.vel.x = damp(P.vel.x, wish.x * DRINK, 9, dt); P.vel.z = damp(P.vel.z, wish.z * DRINK, 9, dt);
        if (P.lockOn && boss()) turnTo(yawToBoss(), 7, dt);
        if (t >= .60 && !healed) {
          healed = true; P.flasks--;
          const got = gainTooth(FLASK_TEETH);
          h_flash(0xf4fbff);
          G.emit('player:heal', { amount: got, pos: P.pos, flasks: P.flasks });
        }
        if (t >= P.dur) { P.drinking = false; goLoco(); }
        break;
      }
      case 'hurt':
        brake(9, dt);
        if (t >= P.dur) goLoco();
        break;
      case 'knockdown':
        brake(5, dt);
        P.pos.y = t < .42 ? Math.max(P.pos.y - dt * 5, Math.sin(t / .42 * Math.PI) * .75) : 0;
        P.iframes = true;
        if (t >= P.dur) { set('getup', .50); G.hero?.play?.('getup', { windup: .1, active: .2, recovery: .2, fade: .1 }); }
        break;
      case 'getup':
        P.iframes = true; brake(12, dt);
        if (t >= P.dur) { P.iframes = false; hitInv = Math.max(hitInv, .35); goLoco(); }
        break;
      case 'grabbed':
        grabT += dt;
        P.vel.set(0, 0, 0);
        if (P.grabPoint) { P.pos.lerp(tmp.copy(P.grabPoint).setY(Math.max(0, P.grabPoint.y - 1.55)), 1 - Math.exp(-16 * dt)); if (boss()) P.yaw = yawToBoss(); }
        if (boss() && !P.grabPoint) turnTo(yawToBoss(), 8, dt);
        if (grabT > 3.4 || (grabT > .3 && boss() && boss().state !== 'grab')) release();     // never hang for ever
        break;
      case 'death':
        brake(6, dt);
        P.pos.y = Math.max(0, P.pos.y - dt * 4);
        break;
      default:
        brake(12, dt);
        if (G.state === 'fight') goLoco();
    }
    if (P.state !== 'heal') P.drinking = false;
  }
  function h_flash(c) { G.hero?.flash?.(c, .2); }

  function collide(dt) {
    const b = boss();
    if (b && P.alive && P.state !== 'grabbed' && P.state !== 'knockdown' && (b.pos.y || 0) + (b.hoverY || 0) < 1.6 && G.state === 'fight') {
      const dx = P.pos.x - b.pos.x, dz = P.pos.z - b.pos.z, d = Math.hypot(dx, dz) || .001, min = (b.radius ?? 1) + P.radius;
      if (d < min) {
        const rolling = P.state === 'roll', out = rolling ? Math.min(min - d, 2.2 * dt) : Math.min(min - d, 9 * dt);
        P.pos.x += dx / d * out; P.pos.z += dz / d * out;
      }
    }
    const R = (G.arenaRadius ?? 24) - .6, r = Math.hypot(P.pos.x, P.pos.z);
    if (r > R) { P.pos.x *= R / r; P.pos.z *= R / r; }
  }

  function steps(dt) {
    if (G.hero?.play) return;                                    // the body emits its own real foot plants
    const v = Math.hypot(P.vel.x, P.vel.z);
    if (!LOCO[P.state] || v < .6) { stepDist = Math.min(stepDist, .5); return; }
    stepDist += v * dt;
    const stride = v > 6.6 ? 2.1 : v > 3.5 ? 1.55 : .95;
    if (stepDist > stride) { stepDist = 0; stepFoot ^= 1; G.emit('player:step', { pos: P.pos, run: v > 3.5, sprint: v > 6.6, foot: stepFoot }); }
  }

  // tell the body what the mind decided
  function dress(h) {
    if (!h) return;
    const sn = Math.sin(P.yaw), cs = Math.cos(P.yaw);
    if (h.root) { h.root.position.copy(P.pos); h.root.rotation.y = P.yaw; }
    h.setLocomotion?.(P.vel.x * cs - P.vel.z * sn, P.vel.x * sn + P.vel.z * cs, { sprint: P.state === 'sprint', locked: P.lockOn });
    const want = P.state === 'silver' ? 3 : P.state === 'heavyCharge' || P.state === 'heavy' ? 1 + P.charge : P.edge > 0 ? .9 : P.coins >= SILVER_COST ? .5 : 0;
    if (Math.abs(want - glow) > .01) {
      glow = want;
      h.setGlow?.(Math.min(1, want === 3 ? 1 : want >= 1 ? .15 + (want - 1) * .85 : want), want === 3 || want === .5 ? 0xbfe6ff : 0xffc46b);
    }
    if (teethShown !== P.teeth) { teethShown = P.teeth; h.setTeeth?.(P.teeth, MAX_TEETH); }
  }

  function reset() {
    P.pos.set(0, 0, 9); P.vel.set(0, 0, 0); P.yaw = Math.PI; knock.set(0, 0, 0);
    P.teeth = MAX_TEETH; P.stamina = MAX_STAMINA; P.coins = 0; P.flasks = MAX_FLASKS;
    P.alive = true; P.lockOn = true; P.edge = 0; P.grabPoint = null;
    hitInv = regenWait = mercy = sprintHold = stepDist = 0; sprintLock = false; riposted = false; glow = -1; teethShown = -1; stepSpeed = 0;
    for (const k in P.habits) P.habits[k] = 0;
    clearAction();
    set('idle');
    if (G.hero?.root) { G.hero.root.position.copy(P.pos); G.hero.root.rotation.y = P.yaw; }
  }

  G.on('state', ({ to }) => {
    if (to === 'intro') { set('intro'); G.hero?.play?.('intro'); }
    if (to === 'fight') { clearAction(); if (P.state === 'intro') goLoco(); }
    if (to === 'victory') { clearAction(); set('victory'); G.hero?.play?.('victory'); }
  });

  return P;
}
