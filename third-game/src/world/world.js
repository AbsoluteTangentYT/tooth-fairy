// The Underpillow: puts the linen, the sky, the light and everything breakable together.
import * as THREE from 'three';
import { air, patchFog, PALETTE } from './atmosphere.js';
import { createTerrain, sheetHeight, RADIUS } from './terrain.js';
import { createSky } from './sky.js';
import { createProps, NEAR_FADE } from './props.js';
import { deed, epitaph, ending } from './epitaph.js';
import { createFeathers } from './feathers.js';
import { createMaw } from './maw.js';
import { createRising } from './rising.js';
import { createDecay } from './decay.js';
import { createFallers } from './fallers.js';
import { createFlies } from './flies.js';
import { clamp, lerp, smooth } from './noise.js';

patchFog();

export function createWorld(game) {
  const { scene, renderer } = game;
  const q = game.settings?.quality, quality = game.quality || (q && q !== 'auto' ? q : 'high');
  const moonDir = new THREE.Vector3(.10, .60, -.80).normalize();            // where the light comes from
  scene.fog = new THREE.FogExp2(0x1a2340, .01);
  scene.background = null;

  // --- lights
  const moon = new THREE.DirectionalLight(0xffffff, 4); moon.castShadow = true;
  const SM = quality === 'low' ? 1024 : 2048; moon.shadow.mapSize.set(SM, SM);
  const sc = moon.shadow.camera; sc.left = -29; sc.right = 29; sc.top = 24; sc.bottom = -20; sc.near = 1; sc.far = 130; sc.updateProjectionMatrix();
  moon.shadow.bias = -.0006; moon.shadow.normalBias = .07; moon.shadow.radius = 2.2;
  moon.position.copy(moonDir).multiplyScalar(72); scene.add(moon, moon.target);
  const door = new THREE.DirectionalLight(0xffffff, 1); door.position.set(-.18, .34, 1).multiplyScalar(60); scene.add(door, door.target);
  const fill = new THREE.HemisphereLight(0xffffff, 0xffffff, 1); scene.add(fill);

  const sky = createSky(renderer, scene, moonDir, quality);
  air.uAirMoonDir.value.set([sky.visDir.x, sky.visDir.y, sky.visDir.z]);
  const terrain = createTerrain(renderer, scene, moonDir, quality);
  const props = createProps(scene, game, quality);
  const feathers = createFeathers(renderer, scene, terrain, quality);
  const maw = createMaw(renderer, scene, quality);
  const rising = createRising(scene, sky.visDir, quality);
  const decay = createDecay(game, terrain, props, maw, sky), fallers = createFallers(game, terrain, props, maw, feathers), flies = createFlies(scene, props, quality);
  props.setGround((x, z) => terrain.height(x, z));

  // --- palettes: everything is a mix of three moods
  const P1 = PALETTE[1], P2 = PALETTE[2], P3 = PALETTE.dawn;
  let mix2 = 0, mix3 = 0, phase = 1, target = 0, speed = 1, dawn = 0, dawnSpeed = 0, flash = 0, crack = 0, flicker = 1, time = 0, gone = 0;
  const v3 = (k, i) => lerp(lerp(P1[k][i], P2[k][i], mix2), P3[k][i], mix3), v1 = k => lerp(lerp(P1[k], P2[k], mix2), P3[k], mix3);
  const setA = (a, k) => { a[0] = v3(k, 0); a[1] = v3(k, 1); a[2] = v3(k, 2); };
  const ivory = props.toothMat.color.clone();
  function mood() {
    setA(air.uAirFar.value, 'far'); setA(air.uAirMoon.value, 'moon'); setA(air.uAirWarm.value, 'warm'); setA(air.uAirZenith.value, 'zenith'); setA(air.uAirDens.value, 'dens');
    const lit = 1 - gone * .82;
    moon.color.setRGB(v3('key', 0), v3('key', 1), v3('key', 2)); moon.intensity = v1('keyI') * flicker * lit * (1 + flash * .8);
    fill.color.setRGB(v3('sky', 0), v3('sky', 1), v3('sky', 2)); fill.groundColor.setRGB(v3('ground', 0), v3('ground', 1), v3('ground', 2)); fill.intensity = v1('hemiI') * (1 - gone * .6) * (1 + flash * .5);
    door.color.setRGB(v3('door', 0), v3('door', 1), v3('door', 2)); door.intensity = v1('doorI');
    scene.environmentIntensity = v1('env') * (1 - gone * .5);
    scene.fog.color.setRGB(v3('far', 0), v3('far', 1), v3('far', 2));
    const U = sky.U; U.uStars.value = v1('stars'); U.uMaw.value = smooth(.12, 1, mix2) * (1 - mix3); U.uDawn.value = mix3; U.uCrack.value = crack * (1 - mix3); U.uFlash.value = flash;
    U.uMoonCol.value.setRGB(lerp(1, 1.05, mix2) * lerp(1, 1.5, mix3), lerp(1.02, .86, mix2) * lerp(1, 1.0, mix3), lerp(1.1, .70, mix2) * lerp(1, .55, mix3)); U.uMoonI.value = lerp(2.3, 2.7, mix2) * lit * lerp(1, 2.6, mix3);
    props.toothMat.color.copy(ivory).multiplyScalar(lerp(lerp(1, .70, mix2), 1, mix3));      // the red moon is stronger: they must not outshine her
    sky.doorMat.uniforms.uDoor.value = Math.max(1 - mix2 * 2.4, mix3);
    terrain.uniforms.uMaw.value = clamp(mix2 * 1.12, 0, 1) * (1 - mix3);
    feathers.U.uLit.value.setRGB(v3('key', 0), v3('key', 1), v3('key', 2)).multiplyScalar(1.05); feathers.U.uAmb.value.setRGB(v3('sky', 0), v3('sky', 1), v3('sky', 2)).multiplyScalar(.42); feathers.U.uGlow.value = mix3 * .6;
    atmosphere.fogColor.setRGB(v3('far', 0), v3('far', 1), v3('far', 2)); atmosphere.moonColor.copy(moon.color); atmosphere.hazeColor.setRGB(v3('moon', 0), v3('moon', 1), v3('moon', 2)); atmosphere.fogDensity = v3('dens', 0); atmosphere.phaseMix = mix2; atmosphere.dawn = mix3;
  }
  const atmosphere = { moonDir, moonVisualDir: sky.visDir, moonColor: new THREE.Color(), fogColor: new THREE.Color(), hazeColor: new THREE.Color(), fogDensity: .01, phaseMix: 0, dawn: 0 };

  // --- reflections for steel, silver and porcelain: one small picture of the sky per mood
  const envs = {};
  function makeEnv(m2, m3) {
    const a = mix2, b = mix3, c = gone; mix2 = m2; mix3 = m3; gone = 0; mood();
    const s = new THREE.Scene(), pm = new THREE.PMREMGenerator(renderer), back = [];
    for (const o of [sky.dome, sky.moon]) { back.push([o, o.parent]); s.add(o); }
    const floor = new THREE.Mesh(new THREE.CircleGeometry(300, 24), new THREE.MeshBasicMaterial({ color: new THREE.Color(v3('ground', 0) * .34, v3('ground', 1) * .34, v3('ground', 2) * .34), fog: false })); floor.rotation.x = -Math.PI / 2; floor.position.y = -3; s.add(floor);
    const lamp = new THREE.Mesh(new THREE.PlaneGeometry(70, 110), new THREE.MeshBasicMaterial({ color: new THREE.Color(v3('door', 0) * 2.4, v3('door', 1) * 2.4, v3('door', 2) * 2.4), side: THREE.DoubleSide, fog: false })); lamp.position.set(-20, 40, 150); s.add(lamp);
    const soft = new THREE.Mesh(new THREE.SphereGeometry(16, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(v3('key', 0) * 7, v3('key', 1) * 7, v3('key', 2) * 7), fog: false })); soft.position.copy(moonDir).multiplyScalar(120); s.add(soft);
    const rt = pm.fromScene(s, .012, .1, 500); for (const [o, p] of back) p.add(o);
    pm.dispose(); mix2 = a; mix3 = b; gone = c; mood();
    return rt.texture;
  }
  mood();
  envs.a = makeEnv(0, 0); envs.b = makeEnv(1, 0); envs.c = makeEnv(0, 1);
  scene.environment = envs.a;

  const tmp = new THREE.Vector3();
  let quake = 0, stepT = 0, lowJaw = 0;
  let beaten = 0;                                         // she kneels: the first grey of morning while you decide
  const on = (n, f) => game.events?.on?.(n, d => { try { f(d || {}); } catch (e) { console.warn('[world]', n, e); } });
  const near = d => d.pos || game.boss?.pos || tmp.set(0, 0, 0);
  on('land', d => { const p = near(d), k = clamp(d.strength ?? .5, 0, 1.2); terrain.ripple(p.x, p.z, .10 + k * .40); terrain.press(p.x, p.z, .5 + k * 1.7, .45 + k * .5); feathers.gust(p.x, p.z, k * 1.8); });
  on('slam', d => { const p = near(d), r = d.r || 3, k = clamp(d.strength ?? 1, .2, 1.6); terrain.ripple(p.x, p.z, .16 + k * .34); terrain.press(p.x, p.z, r * .62, clamp(.45 + k * .5, 0, 1)); feathers.gust(p.x, p.z, k * 1.7); });
  let soles = 0;                                          // how much of the rot he carries out into the clean linen
  on('player:step', d => {
    if (!d.pos) return;
    const y = game.player?.yaw || 0, s = d.foot === 'L' ? .13 : -.13, x = d.pos.x + Math.cos(y) * s, z = d.pos.z - Math.sin(y) * s, l = d.sprint ? .17 : .11, dx = Math.sin(y) * l, dz = Math.cos(y) * l;
    terrain.drag(x - dx, z - dz, x + dx, z + dz, d.sprint ? .19 : .16, d.sprint ? .66 : .46);
    if (decay.foul(x, z)) soles = 1; else if (soles > .1) { terrain.soil(x - dx * 1.3, z - dz * 1.3, x + dx, z + dz, .15, soles); soles *= .93; }
  });
  let rolled = null;
  on('player:roll', () => { const p = game.player.pos; rolled = decay.foul(p.x, p.z) ? { x: p.x, z: p.z, t: 0 } : null; });
  on('boss:flap', d => { const p = near(d); feathers.gust(p.x, p.z, (d.strength ?? .5) * 1.5); });
  on('boss:crash', d => { const p = near(d); terrain.ripple(p.x, p.z, .7); terrain.press(p.x, p.z, 3, .9); feathers.gust(p.x, p.z, 3); });
  on('boss:scream', d => { const p = near(d); terrain.ripple(p.x, p.z, .5); feathers.gust(p.x, p.z, 3); });
  on('boss:swing', d => { const p = near(d); feathers.gust(p.x, p.z, .7); });
  // the crest in the linen lights up for a perfect roll and a clean parry
  on('player:perfect', () => { glow = 1; });
  on('player:parry', d => { if (d.grade === 'clean') glow = 1; });
  on('boss:phase', d => { if (d.phase === 2 && phase !== 2) world.setPhase(2, 6); });
  on('boss:beaten', () => { beaten = 1; storm = 0; });
  on('boss:gone', () => { rising.start(); props.lift(); });
  on('player:death', () => { sleep = 1; });
  // what he was doing when the blow came goes on his stone
  let act = 'idle', actAt = -9;
  on('player:hurt', () => { const a = deed(game.player, game.boss); if (a !== 'down' || time - actAt > 2.5) act = a; actAt = time; });
  // her last storm has weather: lightning in the window from the moment she says it until she is on her knees
  let storm = 0, strike = 0, again = 0;
  on('boss:line', d => { if (d.id === 'white') { storm = 22; strike = .5; } });
  on('boss:kneel', () => { storm = 0; });
  function weather(dt) {
    if (again > 0 && (again -= dt) <= 0) flash = Math.max(flash, .4);
    if (storm <= 0) return;
    storm -= dt; strike -= dt; if (strike > 0) return;
    strike = 1.9 + Math.random() * 1.7; flash = .7 + Math.random() * .25; again = .13;      // one stroke and its echo
    game.events?.emit?.('world:thunder', { pos: new THREE.Vector3(moonDir.x, 0, moonDir.z).setLength(40).setY(14), k: flash });
  }
  let end = null;                                         // where she was beaten, and how: the next night a stone stands for it
  on('boss:death', d => { props.sweep(); const p = near(d); end = game.practice ? null : { x: p.x, z: p.z, paid: !!d.paid }; });
  on('fight:start', () => {
    if (end && !game.practice) { props.addGrave(end.x, end.z, ending(end.paid, game.memory?.wins || 1), end.paid ? 'paid' : 'struck'); end = null; }
    props.raise();
  });
  props.onRise = s => {
    terrain.ripple(s.x, s.z, .34); terrain.press(s.x, s.z, 1.5, .8); feathers.gust(s.x, s.z, 2.2);
    game.events?.emit?.('grave:rise', { pos: new THREE.Vector3(s.x, s.y + 1, s.z), lines: s.lines, n: game.memory?.deaths || 1 });
  };
  on('state', d => { if (d.to === 'victory') world.setDawn(7); props.portrait(d.to === 'title'); });
  let glow = 0, sleep = 0;
  // where the scythe bites the sheet it opens it: a and b are where the tip was and is
  let cutX = 0, cutZ = 0, cutT = 0;
  let nTooth = 0;
  maw.onTooth = (o, x, z) => {
    if (quake <= 0) return;
    if (nTooth++ % 3 === 0) { terrain.ripple(x * .9, z * .9, .42); feathers.gust(x * .8, z * .8, 2.4); }
    game.events?.emit?.('maw:tooth', { pos: new THREE.Vector3(x, 1.5, z), n: nTooth });
  };
  maw.onFall = (o, x, z) => { terrain.ripple(x * .82, z * .82, .55); feathers.gust(x * .8, z * .8, 3); game.events?.emit?.('maw:fall', { pos: new THREE.Vector3(x, 1.5, z) }); game.events?.emit?.('maw:tooth', { pos: new THREE.Vector3(x * .95, 1.5, z * .95), n: 1 }); };
  const world = {
    blade(a, b, small = false) {
      const y = b.y - terrain.height(b.x, b.z); if (y > (small ? .22 : .5)) return;
      const far2 = (b.x - cutX) ** 2 + (b.z - cutZ) ** 2, x0 = cutT > 0 && far2 < 9 ? cutX : a.x, z0 = cutT > 0 && far2 < 9 ? cutZ : a.z;
      if ((b.x - x0) ** 2 + (b.z - z0) ** 2 < .09) return;
      terrain.tear(x0, z0, b.x, b.z, small ? .11 : .25); cutX = b.x; cutZ = b.z; cutT = .12;
    },
    radius: RADIUS, cameraRadius: RADIUS + 1.2, moonDir, moonVisualDir: sky.visDir, atmosphere, terrain, props, sky, maw, fallers,
    lights: { moon, fill, door, night: door }, breakables: props,
    heightAt: (x, z) => terrain.height(x, z), groundY: (x, z) => terrain.height(x, z), restHeightAt: sheetHeight,
    clamp(pos, r = 0) { const l = Math.hypot(pos.x, pos.z), m = RADIUS - r; if (l > m) { pos.x *= m / l; pos.z *= m / l; } return pos; },
    ripple(x, z, strength = .3) { terrain.ripple(x, z, strength); },
    disturb(pos, radius = 6, strength = .5) { terrain.ripple(pos.x, pos.z, strength * .5); feathers.gust(pos.x, pos.z, strength * 2); },
    gust(x, z, k = 1) { feathers.gust(x, z, k); },
    press: (x, z, r, d) => terrain.press(x, z, r, d), drag: (...a) => terrain.drag(...a), tear: (...a) => terrain.tear(...a), stain: (...a) => terrain.stain(...a),
    smash: (...a) => props.smash(...a), collide: (...a) => props.collide(...a),
    foul: decay.foul,
    addGrave(x, z) { const m = game.memory || {}, name = m.lastKiller || ''; props.addGrave(x, z, epitaph({ deed: act, name, left: game.bossLeft?.() ?? 1, deaths: m.deaths || 1, again: m.killedBy?.[name] || 1 })); },
    // 1 linen, 2 the mouth. seconds = how long the change takes
    setPhase(p, seconds = 6) { if (seconds && typeof seconds === 'object') seconds = seconds.instant ? 0 : 6; phase = p; target = p === 2 ? 1 : 0; speed = seconds > 0 ? 1 / seconds : 1e6; if (seconds > 0 && p === 2) { quake = seconds; terrain.ripple(0, 0, .6); feathers.gust(0, 0, 3); } if (seconds <= 0) { mix2 = target; crack = target; } },
    setDawn(seconds = 7) { dawnSpeed = 1 / Math.max(seconds, .01); },
    setJaw(k) { lowJaw = k; maw.setJaw(k); },
    get phase() { return phase; },
    update(dt, t = 0, ctx = {}) {
      time += dt; const cam = ctx.camera || game.camera, focus = ctx.focus || game.player?.pos;
      if (mix2 !== target) {
        mix2 = target > mix2 ? Math.min(target, mix2 + speed * dt) : Math.max(target, mix2 - speed * dt); crack = smooth(.1, .75, mix2);
        if (quake > 0) { quake -= dt; stepT -= dt; if (stepT <= 0) { stepT = .5; const a = Math.random() * 6.283; terrain.ripple(Math.sin(a) * 9, Math.cos(a) * 9, .16); feathers.gust(Math.sin(a) * 12, Math.cos(a) * 12, 1.2); } }
      }
      cutT -= dt;
      if (dawnSpeed && dawn < 1) { dawn = Math.min(1, dawn + dawnSpeed * dt); mix3 = Math.max(mix3, smooth(0, 1, dawn)); }
      else if (beaten && !dawnSpeed) mix3 += (.22 - mix3) * (1 - Math.exp(-dt * .6));
      if (sleep) gone += (sleep - gone) * (1 - Math.exp(-dt * 1.1));
      if (glow > 0) glow = Math.max(0, glow - dt * 1.4); terrain.uniforms.uGlow.value = glow * glow;
      if (phase === 2 && game.boss?.maxHp) maw.setJaw(beaten || dawnSpeed ? 0 : lowJaw || (1 - clamp(game.boss.hp / game.boss.maxHp, 0, 1)) * .85);
      flash *= Math.exp(-dt * 7); if (flash < .002) flash = 0; weather(dt);
      flicker = 1 + (mix2 > .01 && mix2 < .99 ? Math.sin(time * 31) * .06 * Math.sin(time * 7.3) : 0);
      mood();
      scene.environment = mix3 > .5 ? envs.c : mix2 > .45 ? envs.b : envs.a;
      world.cameraRadius = mix2 > .1 ? RADIUS + .4 : RADIUS + 1.2;
      if (focus) NEAR_FADE.uniforms.uFocus.value.set(focus.x, focus.y + 1.1, focus.z);
      sky.U.uTime.value = time; sky.U.uWane.value = clamp((game.night || 1) - 1, 0, 3);
      terrain.update(dt, time); props.update(dt, time); feathers.update(dt, time, cam?.position); maw.update(dt, time, smooth(.05, 1, mix2) * (1 - mix3));
      rising.update(dt); decay.update(dt); fallers.update(dt); flies.update(dt, game.rot?.wash || 0, focus, renderer);
      if (rolled && (rolled.t += dt) > .42) { const p = game.player.pos; terrain.soil(rolled.x, rolled.z, p.x, p.z, .55, .85); rolled = null; }
      feathers.U.uRot.value = sky.U.uRot.value;
    },
    reset() {
      phase = 1; target = 0; mix2 = mix3 = dawn = dawnSpeed = crack = flash = quake = gone = lowJaw = beaten = sleep = glow = storm = again = 0;
      terrain.wipe(); props.reset(); feathers.reset(); maw.reset(); rising.reset(); decay.reset(); fallers.reset(); flies.reset(); soles = 0; rolled = null; mood();
    },
  };
  return world;
}
