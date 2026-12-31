// The Tooth Fairy's skeleton. Metres, Y up, she faces local +Z, her left is +X.
// Identity on every joint = standing tall, arms and legs hanging straight down.
//   limb.rotation.x < 0  swings it forward      elbow (foreArm) bends with x < 0
//   shin.rotation.x > 0  bends the knee         spine/chest/neck/head.rotation.x > 0 leans forward
//   palms face +Z (forward), thumbs outward     finger[n].rotation.x < 0 curls toward the palm
import * as THREE from 'three';

export const DIM = {
  hipsY: 2.75, spine: 0.45, chest: 0.5, neck: 0.62, head: 0.36, headH: 0.86,
  shoulderX: 0.2, shoulderY: 0.42, clav: 0.34,
  upperArm: 1.05, foreArm: 1.1, hand: 0.45,
  hipX: 0.2, thigh: 1.3, shin: 1.25,
  weaponUp: 3.0, weaponDown: 1.8,
};

// root offset from the wrist (x is mirrored), splay, and the three phalanx lengths
export const FINGERS = [
  { x: 0.085, y: -0.09, z: 0.02, splay: 0.7, len: [0.13, 0.12, 0.13] },
  { x: 0.066, y: -0.235, z: 0, splay: 0.12, len: [0.17, 0.13, 0.17] },
  { x: 0.022, y: -0.25, z: 0, splay: 0.03, len: [0.19, 0.15, 0.19] },
  { x: -0.022, y: -0.245, z: 0, splay: -0.05, len: [0.175, 0.14, 0.18] },
  { x: -0.062, y: -0.225, z: 0, splay: -0.16, len: [0.13, 0.11, 0.15] },
];

export function createRig() {
  const J = {}, P = {};
  const joint = (name, parent, x = 0, y = 0, z = 0) => {
    const o = new THREE.Bone();
    o.name = name;
    o.position.set(x, y, z);
    if (parent) parent.add(o);
    return (J[name] = o);
  };
  const point = (name, parent, x = 0, y = 0, z = 0) => {
    const o = new THREE.Object3D();
    o.name = 'pt_' + name;
    o.position.set(x, y, z);
    parent.add(o);
    return (P[name] = o);
  };
  const d = DIM;

  joint('root', null);
  joint('hover', J.root);
  joint('hips', J.hover, 0, d.hipsY, 0);
  joint('spine', J.hips, 0, d.spine, 0);
  joint('chest', J.spine, 0, d.chest, 0);
  joint('neck', J.chest, 0, d.neck, 0.02);
  joint('head', J.neck, 0, d.head, 0.02);
  joint('jaw', J.head, 0, 0.12, 0.05);

  for (const [s, k] of [[1, 'L'], [-1, 'R']]) {
    joint('clav' + k, J.chest, s * d.shoulderX, d.shoulderY, 0);
    joint('upperArm' + k, J['clav' + k], s * d.clav, 0, 0);
    joint('foreArm' + k, J['upperArm' + k], 0, -d.upperArm, 0);
    joint('hand' + k, J['foreArm' + k], 0, -d.foreArm, 0);
    joint('grip' + k, J['hand' + k], 0, -0.2, 0.05);
    joint('thigh' + k, J.hips, s * d.hipX, -0.12, 0);
    joint('shin' + k, J['thigh' + k], 0, -d.thigh, 0);
    joint('foot' + k, J['shin' + k], 0, -d.shin, 0);
    joint('wingU' + k, J.chest, s * 0.13, 0.32, -0.2);
    joint('wingL' + k, J.chest, s * 0.11, 0.08, -0.2);
    point('palm' + k, J['hand' + k], 0, -0.24, 0.06);
    point('wingTip' + k, J['wingU' + k], s * 3.5, 1.7, 0);
    point('footTip' + k, J['foot' + k], 0, -0.25, 0.1);
  }

  // five fingers a hand, thumb first, three joints each
  for (const [s, k] of [[1, 'L'], [-1, 'R']]) {
    J['fingers' + k] = FINGERS.map((f, i) => {
      const a = joint(`finger${k}${i}a`, J['hand' + k], s * f.x, f.y, f.z);
      const b = joint(`finger${k}${i}b`, a, 0, -f.len[0], 0);
      const c = joint(`finger${k}${i}c`, b, 0, -f.len[1], 0);
      a.rotation.z = s * f.splay;
      return [a, b, c];
    });
  }

  joint('weapon', J.gripR);
  // default carry: staff across the fist, hook up and forward
  J.weapon.rotation.set(-Math.PI / 2, 0, 0);

  point('bladeBase', J.weapon, 0, d.weaponUp - 0.45, -0.1);
  point('haft', J.weapon, 0, 1.2, 0);
  point('bladeTip', J.weapon, 0, d.weaponUp - 0.55, 1.35);
  point('bladeTop', J.weapon, 0, d.weaponUp, 0.35);
  point('mirror', J.weapon, 0, -d.weaponDown, 0);
  point('mouth', J.head, 0, 0.16, 0.34);
  point('mask', J.head, 0, 0.36, 0.36);
  point('core', J.chest, 0, 0.12, 0.05);

  return { root: J.root, joints: J, points: P };
}
