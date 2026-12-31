// Key poses and timing for everything the Tooth Fairy does. Data only; anims.js turns it into movement.
//
// Angles in degrees, lengths in metres. Hand and weapon positions count from the middle of her shoulders,
// along her own axes (x = her left, y = up, z = ahead), so reach stays the same however far she bends.
//   weapon   px py pz = right fist; yaw 0 ahead, + left; pitch + up, past 90 behind her head;
//            roll = where the hook points: 0 down, 90 to her left, -90 to her right, 180 up
//            hgt + hw = keep the hook this high above the floor (hw 0..1 how strictly)
//   left     la 1 = on the shaft at lo; else lx ly lz, fingers along lfy/lfp, palm lfr (0 down, 180 up, -90 inward); fp 1 = the first finger stays straight
//   torso    bend forward, tw to her left, side to her right; hips add hb ht hs; whole body y rx ry rz
// A key only names what changes. The first segment always starts from whatever she was doing.

export const CH = {
  // name: [rest, group]
  y: [0.42, 'hips'], hx: [0, 'hips'], hz: [0, 'hips'], rx: [0, 'hips'], ry: [0, 'hips'], rz: [0, 'hips'],
  hb: [0, 'hips'], ht: [0, 'hips'], hs: [0, 'hips'],
  bend: [6, 'torso'], tw: [-8, 'torso'], side: [0, 'torso'],
  nx: [0, 'head'], ny: [0, 'head'], nz: [0, 'head'], look: [1, 'head'], maw: [0, 'head'],
  clR: [0, 'torso'], cfR: [0, 'torso'], clL: [0, 'torso'], cfL: [0, 'torso'],
  px: [-0.95, 'weapon'], py: [-1.15, 'weapon'], pz: [0.75, 'weapon'],
  yaw: [-38, 'weapon'], pitch: [76, 'weapon'], roll: [20, 'weapon'], er: [0, 'weapon'], rf: [0, 'weapon'],
  hgt: [1, 'weapon'], hw: [0, 'weapon'], fr: [0.95, 'weapon'],
  la: [0, 'free'], lo: [-0.9, 'free'], lx: [0.62, 'free'], ly: [-0.95, 'free'], lz: [0.95, 'free'],
  lfy: [-25, 'free'], lfp: [35, 'free'], lfr: [-150, 'free'], lf: [0.8, 'free'], el: [0, 'free'], fl: [0.35, 'free'], fs: [0.3, 'free'], fp: [0, 'free'],
  tL: [-10, 'legs'], tR: [6, 'legs'], sL: [2, 'legs'], sR: [2, 'legs'], kL: [22, 'legs'], kR: [16, 'legs'], aL: [6, 'legs'], aR: [4, 'legs'],
  wr: [6, 'wings'], ws: [24, 'wings'], wlr: [-6, 'wings'], wls: [30, 'wings'], was: [0, 'wings'],
  wa: [1, 'wings'], wq: [1, 'wings'],
  flo: [1, 'legs'],
};
export const CHANNELS = Object.keys(CH);

const pose = (o) => Float32Array.from(CHANNELS, (c) => (c in o ? o[c] : CH[c][0]));
export const BASES = {
  // the collector: upright, unhurried, one hand always open
  p1: pose({ nz: 5, side: 2, lx: 0.8, ly: -0.82, lz: 1.05, lfy: 12, lfp: 12, lfr: 172, lf: 0.9, fl: 0.26, fs: 0.4, cfL: -6 }),
  // the mouth: low, hunched, the hook dragged behind her, fingers ready
  p2: pose({
    y: -0.12, bend: 34, hb: 8, tw: -16, nx: -8, nz: 6, maw: 0.32,
    px: -1.15, py: -1.25, pz: 0.1, yaw: -118, pitch: 6, roll: 0, hgt: 0.9, hw: 0.7,
    lx: 0.85, ly: -0.95, lz: 1.25, lfy: -8, lfp: 8, lfr: -20, lf: 0.8, fl: 0.42, fs: 0.8, clL: 8, cfL: -10,
    tL: -20, tR: -10, kL: 44, kR: 38, sL: 5, sR: 5,
    wr: 26, ws: 42, wlr: 2, wls: 46, wa: 0.6, wq: 1.5,
  }),
};

export const CLIPS = {};

// travel: [[t, 0..1], ...] how far along her lunge she is
function def(name, meta, keys) {
  const tracks = {};
  for (const [t, ch] of keys) {
    for (const c in ch) {
      if (!CH[c]) throw new Error(`clip ${name}: no channel ${c}`);
      (tracks[c] ||= { t: [], v: [] }).t.push(t);
      tracks[c].v.push(ch[c]);
    }
  }
  const tv = meta.travel;
  CLIPS[name] = {
    name, hits: [], turn: [0, 0], marks: [], out: 0.5, hold: false, ...meta,
    travel: (t) => sampleTravel(tv, t), tracks,
  };
}

export function sampleTravel(k, t) {
  if (!k) return 0;
  if (t <= k[0][0]) return k[0][1];
  for (let i = 1; i < k.length; i++) {
    if (t <= k[i][0]) {
      const u = (t - k[i - 1][0]) / (k[i][0] - k[i - 1][0]), s = u * u * (3 - 2 * u);
      return k[i - 1][1] + (k[i][1] - k[i - 1][1]) * s;
    }
  }
  return k[k.length - 1][1];
}

// ------------------------------------------------------------------------------------------------ PHASE 1

// The Sickle: a wide cut, her right to her left. She sinks into it.
def('sweep', {
  dur: 1.95, hits: [{ t0: 0.85, t1: 1.07, part: 'blade' }], turn: [0, 0.72], out: 0.6,
  travel: [[0.66, 0], [1.02, 1]], marks: [[0.62, 'glint'], [0.8, 'swing']],
}, [
  [0.30, { y: 0.62, bend: 0, tw: -30, side: 4, la: 1 }],
  [0.60, { y: 0.66, hz: -0.35, ht: -14, bend: -4, tw: -62, side: 8, la: 1, lo: -0.95, px: -0.95, py: -0.55, pz: -0.05, yaw: -128, pitch: 26, roll: 60, hw: 0, hgt: 0.95, er: 20, look: 1, tL: -26, kL: 44, tR: 10, kR: 30, wr: 26, ws: 6, wlr: 6, wls: 14, wa: 0.4 }],
  [0.74, { y: 0.62, hz: -0.42, ht: -18, bend: 0, tw: -68, side: 9, px: -1.0, py: -0.62, pz: -0.1, yaw: -138, pitch: 22, roll: 74, hw: 0.2 }],
  [0.86, { y: -0.12, hz: 0.1, ht: 6, bend: 22, tw: -34, px: -0.75, py: -1.25, pz: 1.0, yaw: -96, roll: 88, hw: 1 }],
  [0.96, { y: -0.42, hz: 0.3, ht: 14, bend: 32, tw: 10, px: 0.05, py: -1.35, pz: 1.55, yaw: -6, roll: 90, hw: 1, pitch: -28 }],
  [1.07, { y: -0.4, hz: 0.35, ht: 18, bend: 30, tw: 46, px: 0.85, py: -1.2, pz: 1.25, yaw: 86, roll: 92, hw: 1, hgt: 0.95, tL: 6, kL: 40, tR: -20, kR: 30, wr: -4, ws: 40, wls: 44 }],
  [1.24, { y: -0.2, hz: 0.25, bend: 22, tw: 60, side: -6, px: 1.05, py: -0.9, pz: 0.6, yaw: 128, pitch: 4, roll: 100, hgt: 1.7, hw: 0.7, la: 1 }],
  [1.45, { y: 0.05, bend: 16, tw: 58, px: 1.0, py: -0.8, pz: 0.55, yaw: 132, pitch: 14, hw: 0 }],
]);

// The Sickle, Returning: unwinds the other way.
def('sweep2', {
  dur: 1.75, hits: [{ t0: 0.55, t1: 0.77, part: 'blade' }], turn: [0, 0.44], out: 0.6,
  travel: [[0.36, 0], [0.72, 1]], marks: [[0.34, 'glint'], [0.5, 'swing']],
}, [
  [0.34, { y: 0.4, hz: -0.3, ht: 16, bend: 2, tw: 66, side: -8, la: 1, lo: -0.95, px: 0.85, py: -0.6, pz: 0.35, yaw: 140, pitch: 20, roll: -60, hw: 0, hgt: 0.95, wr: 24, ws: 8, wls: 14 }],
  [0.46, { y: 0.36, hz: -0.36, ht: 18, bend: 4, tw: 70, px: 0.85, py: -0.65, pz: 0.3, yaw: 146, pitch: 16, roll: -78, hw: 0.2 }],
  [0.56, { y: -0.15, hz: 0.1, ht: -4, bend: 24, tw: 34, px: 0.7, py: -1.25, pz: 1.0, yaw: 98, roll: -88, hw: 1 }],
  [0.66, { y: -0.45, hz: 0.3, ht: -14, bend: 33, tw: -10, px: 0.0, py: -1.35, pz: 1.55, yaw: 4, pitch: -28, roll: -90, hw: 1 }],
  [0.77, { y: -0.4, hz: 0.32, ht: -18, bend: 28, tw: -44, px: -0.85, py: -1.2, pz: 1.2, yaw: -86, roll: -92, hw: 1, hgt: 0.95, wr: -4, ws: 40, wls: 44 }],
  [0.96, { y: -0.15, bend: 18, tw: -56, side: 6, px: -1.2, py: -0.95, pz: 0.45, yaw: -126, pitch: 6, roll: -96, hgt: 1.7, hw: 0.6, la: 0.6 }],
  [1.15, { y: 0.1, bend: 12, tw: -50, px: -1.2, py: -0.95, pz: 0.4, yaw: -128, pitch: 20, hw: 0, la: 0 }],
]);

// The Hook: straight down from behind her head. The point buries itself and she has to work it free.
def('overhead', {
  dur: 3.0, hits: [{ t0: 1.05, t1: 1.2, part: 'blade' }], turn: [0, 0.92], out: 0.5,
  travel: [[0.86, 0], [1.16, 1]], marks: [[0.8, 'glint'], [0.98, 'swing'], [1.17, 'slam'], [1.55, 'tug'], [1.95, 'tug'], [2.45, 'free']],
}, [
  [0.40, { y: 0.8, bend: -4, tw: -10, la: 1, lo: -0.9, px: -0.45, py: 0.25, pz: 0.75, yaw: -14, pitch: 104, roll: 0, hw: 0 }],
  [0.85, { y: 1.15, hz: -0.25, hb: -6, bend: -24, tw: -8, nx: 14, la: 1, px: -0.2, py: 0.85, pz: 0.25, yaw: -6, pitch: 146, roll: 0, tL: 10, tR: 18, kL: 48, kR: 60, wr: 34, ws: 0, wlr: 14, wls: 8, wa: 0.5, er: 25, el: 25 }],
  [0.98, { y: 1.2, hz: -0.3, bend: -28, px: -0.2, py: 0.88, pz: 0.18, pitch: 152 }],
  [1.08, { y: 0.5, hz: 0.2, hb: 8, bend: 14, tw: 0, px: -0.12, py: 0.25, pz: 1.5, yaw: 0, pitch: 62 }],
  [1.17, { y: -0.45, hz: 0.45, hb: 14, bend: 48, nx: -20, px: -0.1, py: -1.05, pz: 1.55, yaw: 0, pitch: -14, hgt: 1.05, hw: 1, tL: -30, tR: -8, kL: 60, kR: 46, wr: -16, ws: 44, wls: 50 }],
  [1.32, { y: -0.5, bend: 50, px: -0.1, py: -1.0, pz: 1.5, pitch: -16, hgt: 1.02, hw: 1, tw: 0 }],
  // stuck: she hauls on it, twice
  [1.52, { y: -0.36, hz: 0.2, bend: 36, tw: -10, side: 4, px: -0.05, py: -0.95, pz: 1.62, hgt: 1.06 }],
  [1.68, { y: -0.5, hz: 0.4, bend: 48, tw: 4, side: -2, px: -0.1, py: -1.0, pz: 1.5, hgt: 1.02 }],
  [1.92, { y: -0.3, hz: 0.12, bend: 30, tw: 12, side: -5, px: 0.0, py: -0.9, pz: 1.68, hgt: 1.1 }],
  [2.10, { y: -0.48, hz: 0.38, bend: 46, tw: -2, px: -0.1, py: -1.0, pz: 1.5, hgt: 1.02 }],
  [2.36, { y: -0.36, hz: 0.1, bend: 34, tw: -14, px: -0.15, py: -1.0, pz: 1.45, hgt: 1.1, hw: 1, la: 1, nx: -10 }],
  [2.56, { y: 0.5, hz: -0.2, hb: 0, bend: -10, tw: -26, side: 0, px: -0.5, py: -0.3, pz: 0.9, yaw: -20, pitch: 66, hgt: 2.6, hw: 0, la: 0.4, nx: 0 }],
]);

// The Probe: point first, off the shoulder. The honest one.
def('thrust', {
  dur: 1.6, hits: [{ t0: 0.6, t1: 0.78, part: 'blade' }], turn: [0, 0.5], out: 0.55,
  travel: [[0.5, 0], [0.76, 1]], marks: [[0.42, 'glint'], [0.56, 'swing']],
}, [
  [0.28, { y: 0.3, bend: 6, tw: -40, la: 1, lo: 0.85, px: -0.9, py: -0.75, pz: 0.1, yaw: -8, pitch: 4, roll: -170, hw: 0 }],
  [0.48, { y: 0.16, hz: -0.75, ht: -12, bend: 14, tw: -54, side: 6, la: 1, lo: 0.95, px: -0.95, py: -0.72, pz: -0.5, yaw: -2, pitch: -6, roll: -180, hgt: 1.5, hw: 0.5, tL: -34, kL: 60, tR: 14, kR: 50, wr: 30, ws: 40, wls: 44 }],
  [0.56, { hz: -0.8, px: -0.95, py: -0.75, pz: -0.55 }],
  [0.68, { y: -0.35, hz: 0.7, ht: 10, bend: 40, tw: 26, side: 0, px: -0.45, py: -0.95, pz: 1.5, yaw: 0, pitch: -24, hgt: 1.15, hw: 1, la: 0.5, tL: 20, kL: 14, tR: 34, kR: 10 }],
  [0.78, { y: -0.38, hz: 0.85, bend: 43, tw: 32, px: -0.35, py: -0.95, pz: 1.75, yaw: 1, hgt: 1.1, hw: 1, la: 0, lx: 1.2, ly: -0.55, lz: -0.6, lfy: 160, lfp: 10, lfr: 0, fl: 0.2, fs: 0.8, ws: 56, wls: 58, wr: 8 }],
  [0.98, { y: -0.3, hz: 0.7, bend: 38, tw: 28, px: -0.38, py: -0.95, pz: 1.6, hgt: 1.05, hw: 1, lx: 1.2, ly: -0.6, lz: -0.5 }],
  [1.12, { y: -0.1, hz: 0.4, bend: 24, tw: 10, px: -0.6, py: -1.0, pz: 1.2, yaw: -10, roll: -120, hgt: 1.5, hw: 0.6 }],
]);

// The Backhand: for people who live behind her. Turns on the spot, hook trailing low.
def('backhand', {
  dur: 1.25, hits: [{ t0: 0.42, t1: 0.6, part: 'blade' }], turn: [0, 0], out: 0.45,
  marks: [[0.26, 'glint'], [0.38, 'swing']],
}, [
  [0.24, { y: 0.35, ry: 24, bend: 2, tw: 40, la: 0, px: 0.35, py: -0.85, pz: 1.05, yaw: 66, pitch: 8, roll: -80, hw: 0.4, hgt: 1.2, wr: 28, ws: 10, look: 0, ny: -40 }],
  [0.34, { y: 0.3, ry: 28, bend: 4, tw: 46, px: 0.4, py: -0.9, pz: 1.0, yaw: 72, roll: -88, hw: 0.6, hgt: 1.0 }],
  [0.42, { y: -0.1, ry: -20, bend: 22, tw: 4, px: -0.6, py: -1.2, pz: 1.05, yaw: -48, roll: -90, hw: 1, hgt: 0.9 }],
  [0.51, { y: -0.35, ry: -70, bend: 28, tw: -40, side: 10, px: -1.45, py: -1.25, pz: 0.25, yaw: -140, pitch: -26, roll: -90, hw: 1, hgt: 0.9, ny: -62 }],
  [0.60, { y: -0.35, ry: -100, bend: 26, tw: -58, side: 12, px: -1.3, py: -1.2, pz: -0.5, yaw: -218, roll: -92, hw: 1, hgt: 1.0 }],
  [0.74, { y: -0.1, ry: -104, bend: 18, tw: -56, px: -1.2, py: -1.0, pz: -0.4, yaw: -244, pitch: -4, roll: -96, hw: 0.4, hgt: 1.6, lx: 1.1, ly: -0.7, lz: 0.5 }],
  [1.05, { ry: -20, look: 0.6, ny: 0 }],
  [1.25, { ry: 0, look: 1 }],
]);

// Loose Change: she counts it out, then flings it.
def('coinfan', {
  dur: 1.5, hits: [], turn: [0, 0.6], out: 0.5, marks: [[0.12, 'coins'], [0.5, 'glint'], [0.7, 'throw']],
}, [
  [0.30, { y: 0.5, bend: 8, tw: 14, lx: 0.35, ly: -0.55, lz: 1.0, lfy: -30, lfp: 60, lfr: 180, lf: 1, fl: 0.45, fs: 0.2, nx: 14, look: 0.5 }],
  [0.56, { y: 0.62, hz: -0.2, bend: -8, tw: 52, side: -6, lx: 1.25, ly: -0.25, lz: -0.55, lfy: 130, lfp: 30, lfr: 180, fl: 0.7, look: 1, nx: 0, clL: 12, wr: 22, ws: 8 }],
  [0.70, { y: 0.1, hz: 0.3, bend: 20, tw: -20, side: 2, lx: 0.55, ly: -0.5, lz: 1.85, lfy: 0, lfp: 5, lfr: 100, fl: 0.0, fs: 1.0, clL: 0, ws: 36 }],
  [0.86, { y: 0.08, bend: 22, tw: -40, lx: -0.35, ly: -0.7, lz: 1.65, lfy: -40, lfp: -5, lfr: 60, fl: 0.1, fs: 0.9 }],
  [1.05, { bend: 16, tw: -34, lx: -0.25, ly: -0.85, lz: 1.5, lfy: -36, fl: 0.25, fs: 0.5 }],
]);

// The Draught: wings wide, a held breath, clap.
def('buffet', {
  dur: 1.4, hits: [{ t0: 0.55, t1: 0.75, part: 'wings' }], turn: [0, 0.35], out: 0.45, marks: [[0.38, 'glint'], [0.55, 'gust']],
}, [
  [0.40, { y: 1.05, hb: -6, bend: -18, tw: 0, nx: 10, wr: 44, ws: -22, wlr: 20, wls: -14, wa: 0.1, lx: 1.35, ly: 0.1, lz: -0.1, lfy: 90, lfp: 50, lfr: 0, fl: 0.15, fs: 0.9, px: -1.35, py: 0.0, pz: -0.05, yaw: -70, pitch: 70, tL: 16, tR: 20, kL: 50, kR: 58 }],
  [0.52, { y: 1.12, bend: -22, wr: 48, ws: -26, wlr: 22, wls: -16 }],
  [0.64, { y: 0.2, hb: 8, bend: 30, nx: -14, wr: -6, ws: 82, wlr: -20, wls: 78, lx: 1.0, ly: -1.0, lz: 1.35, lfy: 20, lfp: -20, px: -1.15, py: -1.1, pz: 0.9, yaw: -70, pitch: 40, tL: -30, tR: -20, kL: 30, kR: 24 }],
  [0.82, { y: 0.15, bend: 32, wr: -10, ws: 78, wls: 74 }],
  [1.0, { y: 0.4, bend: 14, wr: 6, ws: 40, wls: 40, wa: 1 }],
]);

// The Extraction: the open hand. If it closes on nothing she falls after it.
def('extract', {
  dur: 2.3, hits: [{ t0: 0.95, t1: 1.3, part: 'handL' }], turn: [0, 0.88], out: 0.6,
  travel: [[0.88, 0], [1.24, 1]], marks: [[0.55, 'reach'], [0.7, 'glint'], [0.93, 'swing'], [1.28, 'close']],
}, [
  [0.40, { y: 0.5, bend: 0, tw: 34, la: 0, lx: 1.0, ly: -0.2, lz: 0.35, lfy: 40, lfp: 60, lfr: 150, lf: 1, fl: 0.1, fs: 1.2, px: -1.0, py: -1.15, pz: 0.4, yaw: -80, pitch: 48 }],
  [0.70, { y: 0.62, hz: -0.55, ht: 12, bend: -6, tw: 58, side: -8, nz: 16, lx: 1.2, ly: 0.05, lz: -0.35, lfy: 60, lfp: 72, lfr: 170, fl: 0.0, fs: 1.6, clL: 14, px: -1.15, py: -1.0, pz: 0.5, yaw: -96, pitch: 34, wr: 32, ws: -4, wls: 4, wa: 0.3, tL: 10, kL: 40, tR: 16, kR: 56 }],
  [0.90, { y: 0.62, hz: -0.68, bend: -8, tw: 62, lx: 1.2, ly: 0.05, lz: -0.45, fl: 0.0 }],
  [1.02, { y: -0.75, hz: 0.5, ht: -8, bend: 46, tw: 0, side: 0, nz: 0, lx: 0.6, ly: -1.35, lz: 1.45, lfy: -5, lfp: -30, lfr: -40, fl: 0.02, fs: 1.6, clL: 0, cfL: -14 }],
  [1.18, { y: -1.05, hz: 1.15, ht: -14, bend: 58, tw: -34, lx: 0.1, ly: -1.32, lz: 1.75, lfy: -12, lfp: -30, lfr: -60, fl: 0.05, fs: 1.4, px: -1.45, py: -0.5, pz: -0.7, yaw: -150, pitch: 20, ws: 58, wls: 60, wr: 10, tL: 26, kL: 20, tR: 40, kR: 14 }],
  [1.30, { y: -1.08, hz: 1.3, bend: 62, tw: -40, lx: -0.05, ly: -1.32, lz: 1.72, fl: 0.95, fs: 0.2 }],
  // nothing in it
  [1.55, { y: -0.95, hz: 1.25, bend: 58, tw: -36, side: 6, lx: 0.0, ly: -1.2, lz: 1.6, lfp: -10, fl: 0.9, nx: 10, look: 0.3 }],
  [1.80, { y: -0.5, hz: 0.8, bend: 40, tw: -16, side: 0, lx: 0.3, ly: -0.95, lz: 1.35, lfy: -20, lfp: 40, lfr: 180, fl: 0.15, fs: 0.6, nx: 16, look: 0.1 }],
]);

// Got you: up to the mask, a tooth out, and away with the rest.
def('extractHold', {
  dur: 2.8, hits: [], turn: [0, 0], out: 0.55, marks: [[0.1, 'close'], [1.05, 'reach'], [1.4, 'pull'], [2.1, 'throw']],
}, [
  [0.12, { y: -0.6, hz: 0.9, bend: 48, tw: -24, la: 0, lx: 0.1, ly: -1.2, lz: 1.75, lfy: 0, lfp: 10, lfr: -90, lf: 1, fl: 0.7, fs: 0.3, nx: 0, look: 0.6 }],
  [0.65, { y: 0.75, hz: 0.1, ht: 0, bend: -6, tw: -14, lx: 0.3, ly: 0.05, lz: 1.75, lfy: -4, lfp: 40, lfr: -90, fl: 0.62, look: 0, nx: 4, ny: 8, nz: -14, px: -1.1, py: -0.9, pz: 0.9, yaw: -70, pitch: 66, wr: 24, ws: 10, wls: 16, tL: 8, kL: 34, tR: 14, kR: 50 }],
  [1.10, { y: 0.8, bend: 2, tw: -4, lx: 0.24, ly: 0.12, lz: 1.45, px: -0.55, py: -0.1, pz: 1.15, yaw: 14, pitch: 72, roll: 60, nx: 8, nz: -20 }],
  [1.32, { bend: 6, lx: 0.22, ly: 0.12, lz: 1.4, px: -0.35, py: -0.12, pz: 1.2, yaw: 24, pitch: 70, nz: -22, maw: 0.1 }],
  [1.42, { y: 0.9, bend: -12, tw: -24, lx: 0.3, ly: 0.18, lz: 1.6, px: -1.0, py: 0.2, pz: 0.7, yaw: -40, pitch: 84, roll: 30, nz: 6, nx: -10 }],
  [1.72, { y: 0.9, bend: -4, tw: 10, lx: 0.55, ly: 0.2, lz: 1.5, lfy: 20, nx: 6, nz: 14 }],
  [1.96, { y: 0.85, hz: -0.2, bend: -10, tw: 54, lx: 1.3, ly: 0.25, lz: 0.0, lfy: 100, lfp: 40, fl: 0.66, ny: 0, look: 0.5 }],
  [2.10, { y: 0.3, hz: 0.3, bend: 22, tw: -8, lx: 0.7, ly: -0.1, lz: 1.75, lfy: 0, lfp: 0, lfr: -30, fl: 0.0, fs: 1.0, look: 1 }],
  [2.28, { y: 0.2, bend: 26, tw: -34, lx: -0.2, ly: -0.8, lz: 1.6, lfy: -40, lfp: -20, fl: 0.2, fs: 0.5, nx: 0, nz: 0, maw: 0 }],
]);

// He bit her. She lets go of everything, shakes her hand, and puts the finger in her mouth.
def('bitten', {
  dur: 1.7, hits: [], turn: [0, 0], out: 0.45, marks: [[0.04, 'shriek'], [1.42, 'step']], veil: [0.92, 1.4],
}, [
  [0.10, { y: 1.0, hz: -0.4, hb: 0, bend: -24, tw: 26, side: -6, look: 0, nx: -22, ny: 10, nz: 14, maw: 0.9, la: 0, px: -1.3, py: -0.7, pz: 0.3, yaw: -90, pitch: 50, roll: 0, hw: 0, lx: 1.35, ly: 0.55, lz: 0.35, lfy: 70, lfp: 60, lfr: 0, lf: 1, fl: 0, fs: 1.3, wr: 50, ws: -24, wlr: 22, wls: -12, wa: 0.4, wq: 3, tL: -30, kL: 60, tR: -10, kR: 50 }],
  [0.30, { y: 0.8, bend: 6, tw: 8, nx: 12, lx: 1.15, ly: -0.05, lz: 0.75, lfp: 20, lfr: -40, fs: 0.8 }],
  // it stings
  [0.38, { ly: -0.55, lfp: -50, side: 4 }], [0.46, { ly: 0.05, lfp: 50, side: -5 }], [0.54, { ly: -0.6, lfp: -55, side: 4 }], [0.62, { ly: 0, lfp: 45, side: -5 }], [0.70, { ly: -0.5, lfp: -45, side: 3 }],
  [0.95, { y: 0.45, hz: -0.2, bend: 20, tw: 14, side: 0, nx: 18, ny: 0, nz: -12, maw: 0.25, lx: 0.4, ly: 0, lz: 0.8, fl: 0.55, fs: 0.1, wr: 14, ws: 30, wlr: -4, wls: 36, wa: 0.7, wq: 1.4 }],
  [1.25, { bend: 22, nx: 14, nz: 8, look: 0.7, maw: 0.1, lx: 0.8, ly: -0.4, lz: 0.9, lfy: 40, lfp: 0, lfr: 0 }],
]);

// The Night Visit: off the ground, a long look down, and through you.
def('dive', {
  dur: 3.6, hits: [{ t0: 1.95, t1: 2.65, part: 'blade' }], turn: [0, 1.85], out: 0.6,
  travel: [[1.88, 0], [2.1, 0.12], [2.62, 0.88], [3.1, 1]],
  marks: [[0.55, 'crouch'], [0.72, 'takeoff'], [1.55, 'glint'], [1.9, 'swing'], [2.7, 'land']],
}, [
  [0.40, { y: -0.5, bend: 34, hb: 6, tw: 0, la: 0, px: -1.1, py: -1.2, pz: 0.6, yaw: -70, pitch: 40, roll: 0, lx: 1.1, ly: -1.0, lz: 0.4, lfy: 40, lfp: -40, lfr: 0, fl: 0.2, tL: -50, kL: 90, tR: -30, kR: 80, wr: 40, ws: -10, wlr: 16, wls: -8, wa: 0.1, wq: 1 }],
  [0.66, { y: -0.62, bend: 40, wr: 46, ws: -16 }],
  [0.86, { y: 1.6, bend: -10, hb: -8, wr: -14, ws: 60, wlr: -16, wls: 60, tL: 14, kL: 14, tR: 20, kR: 10, lx: 0.9, ly: -1.3, lz: -0.1 }],
  [1.05, { y: 3.1, wr: 44, ws: -8, wls: -4, wa: 1.6, wq: 2.6 }],
  [1.50, { y: 5.3, hz: -0.6, rx: 8, bend: 6, tw: -30, la: 1, lo: -0.9, px: -0.8, py: 0.35, pz: 0.25, yaw: -70, pitch: 96, roll: 50, wr: 34, ws: 4, tL: -20, kL: 60, tR: 10, kR: 70, wa: 1.5, wq: 2.4, nx: 10 }],
  [1.80, { y: 5.6, hz: -0.8, rx: 4, bend: -8, tw: -46, px: -0.9, py: 0.45, pz: -0.05, yaw: -98, pitch: 88, roll: 60, wr: 48, ws: -14, wlr: 24, wls: -10, wa: 0.4 }],
  [1.90, { y: 5.5, rx: 14 }],
  [2.10, { y: 3.0, hz: 0.2, rx: 58, bend: 8, tw: -34, px: -1.05, py: -0.7, pz: 0.55, yaw: -70, pitch: 4, roll: 84, hgt: 0.8, hw: 0.4, wr: 4, ws: 62, wlr: -10, wls: 64, tL: 24, kL: 12, tR: 30, kR: 10, wa: 0.15, nx: -30 }],
  [2.28, { y: 0.55, rx: 66, bend: 4, tw: -16, px: -0.75, py: -0.95, pz: 1.05, yaw: -46, pitch: -20, roll: 90, hgt: 0.8, hw: 1, nx: -40 }],
  [2.50, { y: 0.15, rx: 56, tw: 12, px: 0.05, py: -1.0, pz: 1.35, yaw: 14, roll: 90, hgt: 0.8, hw: 1 }],
  [2.68, { y: -0.1, hz: 0.1, rx: 22, bend: 26, tw: 40, px: 0.8, py: -1.1, pz: 1.1, yaw: 84, roll: 94, hgt: 0.95, hw: 1, nx: -14, ws: 10, wr: 30, wls: 10, tL: -34, kL: 40, tR: -20, kR: 30 }],
  [2.86, { y: -0.45, rx: 0, bend: 38, tw: 52, px: 0.95, py: -1.0, pz: 0.6, yaw: 126, pitch: 0, hgt: 1.5, hw: 0.7, la: 1, nx: -8, ws: 0, wr: 40, wa: 0.6, wq: 1.4, tL: -46, kL: 80, tR: -14, kR: 70 }],
  [3.10, { y: -0.3, bend: 30, tw: 40, yaw: 120, pitch: 14, hw: 0, la: 0.6 }],
]);

// She can never leave one lying there. And she always pays.
def('collect', {
  dur: 2.6, hits: [], turn: [0, 0.5], out: 0.45, travel: [[0.1, 0], [0.75, 1]],
  marks: [[0.7, 'reach'], [0.9, 'close'], [1.3, 'admire'], [2.05, 'coin'], [2.1, 'rise']],
}, [
  [0.45, { y: -0.6, hz: -0.1, bend: 26, tw: -14, la: 0, lx: 0.5, ly: -1.2, lz: 1.5, lfy: 0, lfp: -40, lfr: -20, lf: 1, fl: 0.1, fs: 0.7, px: -1.2, py: -0.9, pz: 0.2, yaw: -120, pitch: 40, look: 0, nx: 14, tL: -60, kL: 90, tR: -10, kR: 80 }],
  [0.82, { y: -1.42, hz: 0, hb: 14, bend: 58, tw: -24, lx: 0.25, ly: -1.62, lz: 1.25, lfy: -5, lfp: -62, lfr: -10, fl: 0.15, fs: 0.8, tL: -92, kL: 96, tR: 2, kR: 84, sL: 10, sR: 8, aR: -20, aL: -4, flo: 0, nx: 6, wr: 18, ws: 46, wls: 52, wa: 0.25, px: -1.35, py: -0.75, pz: -0.1, yaw: -138, pitch: 30 }],
  [0.94, { bend: 58, ly: -1.62, fl: 0.9, fs: 0.1 }],
  // holds it up to the moon
  [1.30, { y: -1.3, hb: 4, bend: 20, tw: 4, lx: 0.32, ly: -0.25, lz: 1.1, lfy: -20, lfp: 78, lfr: 180, fl: 0.72, nx: -6, ny: 6, nz: -16 }],
  [1.75, { y: -1.28, bend: 14, tw: 8, lx: 0.36, ly: -0.1, lz: 1.05, lfy: -26, fl: 0.7, nx: -10, nz: -20 }],
  // and lays a coin where it was
  [2.06, { y: -1.38, bend: 48, tw: -18, lx: 0.3, ly: -1.45, lz: 1.35, lfy: 0, lfp: -40, lfr: 0, fl: 0.4, nx: 4, nz: 0, flo: 0 }],
  [2.16, { fl: 0.05, bend: 46 }],
]);

// ------------------------------------------------------------------------------------------------ HURT

// A rotten one. It was down before she tasted it.
def('gag', {
  dur: 3.5, hits: [], turn: [0, 0], out: 0.7,
  marks: [[0.3, 'gulp'], [0.72, 'choke'], [1.38, 'retch'], [2.04, 'retch'], [2.52, 'spit'], [3.1, 'rise']],
}, [
  [0.28, { y: -0.7, hz: 0, hb: 4, bend: 4, tw: 0, side: 0, la: 0, lx: 0.3, ly: 0.6, lz: 0.66, lfy: -95, lfp: 12, lfr: -90, lf: 1, fl: 0.72, fs: 0.1, nx: 0, ny: 0, nz: 0, look: 0, maw: 0.75, px: -0.9, py: -0.7, pz: 0.7, yaw: -30, pitch: 70, roll: 0, hw: 0, wr: 20, ws: 20, wlr: 0, wls: 24, wa: 0.4, wq: 1 }],
  [0.40, { maw: 0.0, nx: -10 }],
  // delicious
  [0.62, { y: -0.2, hb: 0, bend: -10, lx: 0.9, ly: 0.3, lz: 0.7, lfp: 40, lfr: -30, fl: 0.1, fs: 1, nx: -28, nz: 10, px: -1.2, py: -0.5, pz: 0.5, wr: 40, ws: -10, wlr: 14, wls: -6, tL: -20, kL: 40, tR: -6, kR: 40, flo: 0.4 }],
  // no
  [0.76, { y: -0.4, hz: -0.2, bend: 26, nx: 24, nz: 0, maw: 0.2, lx: 0.3, ly: 0.16, lz: 0.42, lfy: -88, lfp: 24, lfr: -90, fl: 0.55, fs: 0.7, px: -1.4, py: 0.1, pz: 0.2, yaw: -70, pitch: 60, wr: 0, ws: 62, wlr: -6, wls: 64, wa: 0.2, wq: 2 }],
  [0.92, { y: 0.0, hz: -0.5, bend: -10, tw: 24, side: 16, nx: -28, nz: 24, px: -1.6, py: 0.35, pz: 0.1, wr: 46, ws: 0, wlr: 16, wls: 4, wa: 2.6, wq: 5 }],
  [1.10, { y: -0.2, hz: -0.8, bend: 4, tw: -22, side: -16, nx: -12, nz: -24, lx: 0.27, ly: 0.2, lz: 0.4, lfy: -88, lfp: 26, fl: 0.75, px: -1.5, py: 0.0, wr: 24 }],
  [1.25, { y: 0.05, hz: -0.9, bend: -26, tw: 0, side: 0, nx: -36, nz: 0, maw: 0.6, px: -1.5, py: 0.1, pz: 0.0, pitch: 70, wr: 58, ws: -24, wlr: 26, wls: -20, wa: 0.4, wq: 1 }],
  [1.40, { y: -0.95, hz: -0.4, hb: 16, bend: 74, nx: 16, maw: 1, lx: 0.16, ly: -0.72, lz: 0.62, lfy: -80, lfp: -10, lfr: -90, wr: -46, ws: 14, wlr: -40, wls: 10, px: -0.7, py: -0.6, pz: 0.95, yaw: -14, pitch: 76, flo: 0 }],
  [1.58, { y: -1.1, bend: 56, nx: 2, maw: 0.45, wr: -30 }],
  [1.86, { y: -0.8, bend: 6, nx: -32, side: 9, nz: 16, maw: 0.3, wr: 12, ws: 30, wlr: -8, wls: 34 }],
  // on her knees, and everything hangs
  [2.05, { y: -1.4, hz: 0, hb: 12, bend: 70, side: 0, nx: 14, nz: 0, maw: 1, lx: 0.8, ly: -1.55, lz: 1.05, lfy: 8, lfp: -34, lfr: 0, fl: 0.22, fs: 0.9, tL: -4, kL: 93, tR: -10, kR: 97, sL: 12, sR: 12, aL: -10, aR: -10, px: -0.62, py: -0.55, pz: 1.05, pitch: 80, wr: -58, ws: 6, wlr: -46, wls: 4, wa: 0.1, wq: 0.6 }],
  [2.20, { bend: 50, nx: -4, maw: 0.5, wr: -48 }],
  [2.38, { bend: 32, nx: -30, maw: 0.35, wr: -44 }],
  [2.52, { y: -1.4, hz: 0.2, bend: 68, nx: -22, maw: 1, wr: -30, ws: 20 }],
  [2.72, { y: -1.4, bend: 72, nx: 6, maw: 0.85, wr: -58, ws: 6, wlr: -48 }],
  [3.05, { bend: 58, nx: 30, nz: 8, maw: 0.3, ly: -1.5, wr: -52, wlr: -44, wls: 6 }],
  [3.5, { y: -1.3, hz: 0, bend: 44, nx: 20, nz: 4, maw: 0.25, ly: -1.3, wr: -30, ws: 20, wlr: -30, wls: 24 }],
]);

// His rotten tooth again, this time without the manners: a long breath in, and out it comes.
def('spitback', {
  dur: 1.9, hits: [], turn: [0, 0.85], out: 0.5, marks: [[0.15, 'inhale'], [0.72, 'glint'], [1.0, 'throw'], [1.42, 'wipe']], veil: [1.2, 1.62],
}, [
  [0.22, { y: 0.0, hz: -0.1, hb: 6, bend: 34, tw: 0, side: 0, nx: 14, ny: 0, nz: 0, look: 0.3, maw: 0.05, la: 0, lx: 0.35, ly: 0.12, lz: 0.6, lfy: -80, lfp: 20, lfr: -90, lf: 1, fl: 0.4, fs: 0.3, px: -1.1, py: -0.8, pz: 0.4, yaw: -70, pitch: 60, hw: 0, wr: -8, ws: 50, wlr: -14, wls: 52, wa: 0.3, wq: 1 }],
  // everything goes up and back, the chest first and the head last
  [0.60, { y: 0.75, hz: -0.55, hb: -8, bend: -26, nx: -20, look: 0.1, maw: 0.2, lx: 1.35, ly: -0.2, lz: -0.3, lfy: 110, lfp: 20, lfr: 0, fl: 0.1, fs: 1.1, px: -1.45, py: -0.15, pz: -0.25, yaw: -110, pitch: 48, wr: 50, ws: -18, wlr: 22, wls: -12, wa: 0.15, tL: 14, tR: 18, kL: 46, kR: 54 }],
  [0.88, { y: 0.92, hz: -0.72, bend: -34, nx: -34, maw: 0.3, wr: 58, ws: -26, wlr: 26, wls: -18, wa: 0.1 }],
  // out
  [1.00, { y: 0.1, hz: 0.55, hb: 12, bend: 44, nx: -30, look: 0.4, maw: 1, lx: 1.2, ly: -0.7, lz: -0.55, px: -1.35, py: -0.9, pz: -0.35, pitch: 26, wr: -20, ws: 70, wlr: -22, wls: 68, tL: -30, tR: 10, kL: 34, kR: 30 }],
  [1.12, { y: 0.0, hz: 0.7, bend: 52, nx: -22, maw: 0.55, wr: -26, ws: 74 }],
  // the back of the hand across the mouth
  [1.36, { y: 0.1, hz: 0.3, hb: 6, bend: 18, nx: -4, nz: 6, look: 0.8, maw: 0.05, lx: 0.42, ly: 0.42, lz: 0.72, lfy: -96, lfp: 10, lfr: 90, lf: 1, fl: 0.5, fs: 0.2, px: -1.1, py: -1.05, pz: 0.4, yaw: -70, pitch: 50, wr: 10, ws: 36, wlr: -4, wls: 38, wa: 0.7 }],
  [1.56, { bend: 10, nx: -8, nz: -12, tw: 16, lx: 1.05, ly: 0.3, lz: 0.75, lfy: -60, lfp: 20 }],
]);

// She has so many. She pulls out one of the bad ones, has a look at it, and throws it at you.
def('pluck', {
  dur: 2.1, hits: [], turn: [0, 1.3], out: 0.5, marks: [[0.60, 'pull'], [1.12, 'glint'], [1.42, 'throw']], veil: [0.12, 0.6],
}, [
  [0.26, { y: 0.35, hz: -0.05, hb: 0, bend: 12, tw: -6, side: 0, nx: 4, ny: 8, nz: 12, look: 0.4, maw: 1, la: 0, lx: 0.3, ly: 0.4, lz: 0.8, lfy: -90, lfp: 14, lfr: -90, lf: 1, fl: 0.6, fs: 0.1, px: -1.25, py: -0.95, pz: 0.35, yaw: -106, pitch: 26, roll: 0, hw: 0, wr: 8, ws: 36, wlr: -6, wls: 38, wa: 0.4, wq: 1.2 }],
  [0.40, { bend: 17, nx: 14, nz: -6, tw: 0 }], [0.48, { bend: 11, nx: 4, nz: 14 }],
  // out it comes
  [0.60, { y: 0.6, bend: -10, tw: 26, side: -8, nx: -22, ny: -22, nz: -22, maw: 0.9, lx: 1.15, ly: 0.62, lz: 0.9, lfy: 0, lfp: 80, lfr: 90, fl: 0.7, wr: 48, ws: -22, wlr: 20, wls: -14 }],
  [0.84, { y: 0.55, bend: -2, tw: 14, side: 0, nx: 0, ny: 26, nz: 16, look: 0, maw: 0.35, lx: 0.98, ly: 0.66, lz: 1.0, wr: 24, ws: 12, wlr: 2, wls: 18, wa: 0.6 }],
  [1.08, { bend: 0, ny: 28, nz: 22, maw: 0.2 }],
  // yours
  [1.28, { y: 0.7, hz: -0.35, bend: -18, tw: 58, side: 4, nx: -6, ny: -30, nz: 0, look: 0.6, maw: 0.7, lx: 1.4, ly: 0.7, lz: -0.35, lfy: 130, lfp: 70, lfr: 90, fl: 0.75, wr: 44, ws: -10, wls: -4 }],
  [1.42, { y: 0.35, hz: 0.35, bend: 22, tw: -26, side: 0, nx: -14, ny: 6, look: 0.8, maw: 1, lx: 0.35, ly: 0.3, lz: 1.75, lfy: -4, lfp: -4, lfr: 0, fl: 0.05, fs: 0.9, wr: 0, ws: 48, wlr: -10, wls: 50, tL: 10, kL: 40, tR: -16, kR: 40 }],
  [1.60, { hz: 0.4, bend: 30, tw: -44, nx: -14, lx: -0.2, ly: -0.7, lz: 1.5, lfy: -40, lfp: -40, maw: 0.4 }],
]);

// "Oh no. I insist." Both wings from far behind her, slapped together on it.
def('clapback', {
  dur: 1.0, hits: [], turn: [0, 0.3], out: 0.4, marks: [[0.34, 'clap']],
}, [
  [0.20, { y: 0.8, hz: -0.3, hb: -6, bend: -16, tw: 0, nx: -6, maw: 0.1, la: 0, wr: 14, ws: 56, wlr: -4, wls: 54, wa: 0, lx: 1.4, ly: 0.0, lz: -0.1, lfy: 90, lfp: 40, lfr: 0, fl: 0.1, fs: 1.1, px: -1.4, py: 0.0, pz: -0.1, yaw: -80, pitch: 64, hw: 0, tL: 14, tR: 18, kL: 46, kR: 52 }],
  [0.34, { y: 0.2, hz: 0.45, hb: 8, bend: 26, nx: -16, maw: 0.7, wr: 6, ws: -80, wlr: -10, wls: -74, lx: 1.1, ly: -0.9, lz: 0.9, px: -1.2, py: -1.0, pz: 0.6, pitch: 40, tL: -28, tR: -10, kL: 30, kR: 26 }],
  [0.46, { y: 0.15, hz: 0.5, bend: 30, wr: 4, ws: -70, wls: -64, maw: 0.4 }],
  [0.72, { bend: 14, nx: -4, wr: 14, ws: 10, wls: 14, wa: 0.8 }],
]);

// It comes home, straight between her teeth.
def('swallow', {
  dur: 1.3, hits: [], out: 0.45, marks: [[0.05, 'gulp'], [0.5, 'choke']],
}, [
  [0.09, { y: 0.45, hz: -0.7, hb: -8, bend: -32, tw: 10, side: 8, nx: -44, ny: 0, nz: 14, look: 0, maw: 1, la: 0, lx: 1.35, ly: 0.15, lz: 0.2, lfy: 80, lfp: 50, lfr: 0, fl: 0.0, fs: 1.3, px: -1.5, py: 0.05, pz: -0.1, yaw: -110, pitch: 66, hw: 0, wr: 52, ws: -26, wlr: 24, wls: -20, wa: 0.1, tL: -34, kL: 24, tR: -14, kR: 46 }],
  [0.24, { y: 0.2, hz: -1.1, bend: -24, nx: -30, maw: 0.1 }],
  // both hands would go to her throat if one of them were not full
  [0.50, { y: -0.3, hz: -1.0, hb: 6, bend: 30, tw: -14, side: -10, nx: 20, nz: -14, maw: 0.25, lx: 0.28, ly: 0.14, lz: 0.42, lfy: -88, lfp: 24, lfr: -90, lf: 1, fl: 0.7, fs: 0.5, px: -1.3, py: -0.4, pz: 0.3, yaw: -70, pitch: 50, wr: -14, ws: 56, wlr: -18, wls: 58, wa: 1.8, wq: 4 }],
  [0.78, { y: -0.2, hz: -1.1, bend: -4, tw: 16, side: 12, nx: -20, nz: 16, wr: 34, ws: 10, wlr: 8, wls: 14, wa: 2.4, wq: 5 }],
  [1.05, { y: -0.6, hz: -0.8, bend: 38, tw: 0, side: 0, nx: 18, nz: 0, maw: 0.4, wr: -26, ws: 30, wlr: -26, wls: 34, wa: 0.4, wq: 1 }],
]);

// Something very large has come down on her head.
def('bonk', {
  dur: 1.8, hits: [], out: 0.5, marks: [[0.05, 'clang'], [0.12, 'land'], [1.35, 'step']],
}, [
  [0.09, { y: -1.15, hz: 0, hb: 14, bend: 50, tw: 0, side: 6, nx: 44, ny: 0, nz: 8, look: 0, maw: 0.9, la: 0, lx: 1.4, ly: -0.5, lz: 0.5, lfy: 60, lfp: -20, lfr: 0, lf: 1, fl: 0.0, fs: 1.4, px: -1.45, py: -1.0, pz: 0.4, yaw: -80, pitch: 44, hw: 0, wr: -56, ws: 12, wlr: -46, wls: 12, wa: 0, tL: -40, kL: 80, tR: -20, kR: 84 }],
  [0.30, { y: -0.75, bend: 24, nx: -14, maw: 0.2, wr: -30 }],
  // a hand to where it hurts, and everything goes round
  [0.55, { y: -0.5, hx: 0.25, hb: 4, bend: 14, side: 16, nz: 22, nx: 6, ny: 14, lx: 0.4, ly: 1.0, lz: 0.4, lfy: -70, lfp: 20, lfr: 0, fl: 0.35, fs: 0.4, px: -1.2, py: -0.9, pz: 0.5, yaw: -60, pitch: 52, wr: -34, ws: 40, wlr: -26, wls: 44, wa: 0.4, wq: 1.6, tL: -16, kL: 36, tR: 0, kR: 34 }],
  [0.82, { hx: 0.0, hz: 0.25, bend: 26, side: 0, nz: 0, nx: 22, ny: 0 }],
  [1.08, { hx: -0.3, hz: 0.0, bend: 12, side: -16, nz: -22, nx: 4, ny: -14, wr: -24 }],
  [1.30, { hx: 0, y: -0.2, bend: 6, side: 0, nz: 0, nx: -6, ny: 0, lx: 0.7, ly: 0.5, lz: 0.8 }],
  // shaken off
  [1.38, { ny: 24, wr: 18, ws: 8, wls: 12, wa: 1.6, wq: 4 }], [1.46, { ny: -24 }], [1.54, { ny: 18 }], [1.62, { ny: -10, wr: 14, ws: 22, wls: 26 }],
]);

// Steel met steel, and hers came second.
def('recoil', {
  dur: 0.95, hits: [], out: 0.45, marks: [[0.03, 'clang'], [0.42, 'step']],
}, [
  [0.09, { y: 0.5, hz: -0.55, hb: -6, bend: -24, tw: -46, side: 14, nx: -24, ny: 20, nz: 16, look: 0, maw: 0.5, la: 0, px: -1.6, py: 0.5, pz: -0.35, yaw: -140, pitch: 62, roll: 0, hw: 0, lx: 1.35, ly: 0.1, lz: 0.75, lfy: 40, lfp: 50, lfr: 0, lf: 1, fl: 0.0, fs: 1.4, wr: 50, ws: -26, wlr: 24, wls: -18, wa: 0.1, tL: -44, kL: 26, tR: -12, kR: 48 }],
  [0.24, { hz: -1.05, bend: -28, tw: -56, py: 0.55, pz: -0.7, yaw: -160, pitch: 48 }],
  [0.50, { y: 0.0, hz: -0.9, bend: 20, tw: -18, side: 0, nx: 6, ny: 0, nz: 0, look: 0.7, maw: 0.1, px: -1.25, py: -0.8, pz: 0.2, yaw: -110, pitch: 26, lx: 1.1, ly: -0.7, lz: 0.9, wr: 12, ws: 34, wls: 36, wa: 1, tL: -20, kL: 40, tR: 0, kR: 30 }],
]);

// The shaft comes between you and her, held in both hands. It stops a quick cut, not a heavy one (ward.js).
def('ward', {
  dur: 1.5, hits: [], turn: [0, 1.1], out: 0.35, marks: [[0.14, 'up'], [1.15, 'down']],
}, [
  [0.18, { y: -0.1, hz: -0.1, hb: 0, bend: 14, tw: -6, side: 0, nx: 6, ny: 0, nz: -10, look: 0.8, px: -0.42, py: -0.92, pz: 1.12, yaw: 84, pitch: -20, roll: 0, hw: 0, la: 1, lo: 1.15, er: 10, el: 6, fr: 1, wr: 26, ws: -44, wlr: 10, wls: -30, wa: 0.15, wq: 1.2, tL: -26, kL: 44, tR: 4, kR: 30 }],
  [0.60, { bend: 16, py: -0.96, yaw: 82, pitch: -22, nz: -6 }],
  [1.15, { y: -0.1, bend: 14, py: -0.92, pz: 1.12, yaw: 84, pitch: -20, nz: -10, la: 1, wr: 26, ws: -44, wls: -30 }],
]);

// A look in her own mirror. She likes what she sees, until she sees it.
def('preen', {
  dur: 3.0, hits: [], turn: [0, 0.4], out: 0.6, marks: [[0.35, 'mirror'], [1.62, 'gasp'], [2.2, 'step']], veil: [1.72, 2.5], face: 'cheek',
}, [
  [0.50, { y: 0.45, hz: 0, hb: 0, bend: 2, tw: -12, side: 0, nx: 4, ny: 6, nz: 8, look: 0, maw: 0.05, la: 0, px: -0.95, py: -0.62, pz: 0.75, yaw: -124, pitch: -46, roll: 0, hw: 0, lx: 1.1, ly: -0.3, lz: 0.7, lfy: 40, lfp: 50, lfr: 0, lf: 1, fl: 0.2, fs: 0.8, wr: 20, ws: 16, wlr: 0, wls: 22, wa: 0.6, wq: 0.7 }],
  // this side, that side, and the hair
  [0.85, { ny: 34, nz: 16, nx: -4, tw: -18, lx: 0.95, ly: 0.75, lz: 0.4, lfy: -30, lfp: 60, lfr: 0, fl: 0.35, wr: 30, ws: 4, wls: 12 }],
  [1.25, { ny: -26, nz: -14, nx: -2, tw: -6, lx: 1.1, ly: 0.55, lz: 0.5 }],
  // closer
  [1.55, { ny: 6, nz: 0, nx: 12, bend: 16, hz: 0.1, wr: 24, ws: 22, wls: 26, wa: 0.1 }],
  // what is that
  [1.72, { y: 0.75, hz: -0.5, bend: -22, tw: 6, nx: -18, ny: -10, nz: -16, maw: 0.8, px: -1.35, py: -0.45, pz: 0.6, wr: 54, ws: -22, wlr: 24, wls: -14, wa: 0.1 }],
  [2.05, { y: 0.45, bend: -8, nx: 4, ny: -4, nz: 20, maw: 0.2, px: -1.3, py: -0.55, pz: 0.7, yaw: -124, pitch: -40, wr: 30, ws: 26, wls: 30, wa: 1.6, wq: 4 }],
  // it is the mirror's fault
  [2.34, { bend: 14, tw: -44, nz: 6, nx: 0, look: 0.6, px: -1.6, py: -0.2, pz: -0.2, yaw: -120, pitch: 30, wr: 12, ws: 40, wls: 42, wa: 0.8, wq: 1.4 }],
  [2.55, { bend: 16, tw: -20, px: -1.3, py: -0.9, pz: 0.3, yaw: -80, pitch: 50, lx: 0.9, ly: -0.6, lz: 1.0 }],
]);

// Her blade is turned: everything that was behind it goes the other way.
def('stagger', {
  dur: 1.2, hits: [], out: 0.5, marks: [[0.05, 'clang'], [0.5, 'step']],
}, [
  [0.10, { y: 0.25, hz: -0.35, bend: -16, tw: -50, side: 12, la: 0, px: -1.5, py: 0.15, pz: -0.2, yaw: -120, pitch: 58, roll: 0, hw: 0, lx: 1.4, ly: -0.2, lz: 0.2, lfy: 90, lfp: 30, lfr: 0, fl: 0.0, fs: 1.2, nx: -22, nz: 18, look: 0, wr: 40, ws: -10, wls: -6 }],
  [0.30, { y: 0.1, hz: -1.0, bend: -26, tw: -58, side: 16, px: -1.55, py: 0.3, pz: -0.5, yaw: -146, pitch: 50, tL: -46, kL: 30, tR: -10, kR: 50, nx: -10 }],
  [0.62, { y: -0.1, hz: -0.9, bend: 14, tw: -24, side: 4, px: -1.3, py: -0.9, pz: 0.1, yaw: -120, pitch: 20, lx: 1.1, ly: -0.8, lz: 0.6, nx: 10, nz: 0, look: 0.4, ws: 34, wr: 10, wls: 36 }],
]);

// The balance breaks: she is only as tall as anyone else on her knees.
def('kneel', {
  dur: 4.4, hits: [], out: 0.7, marks: [[0.05, 'clang'], [0.55, 'land'], [3.6, 'rise']],
}, [
  [0.14, { y: 0.35, hz: -0.3, bend: -20, tw: 20, la: 0, px: -1.4, py: 0.0, pz: -0.1, yaw: -110, pitch: 70, lx: 1.3, ly: 0.0, lz: 0.2, fl: 0, fs: 1.2, nx: -30, look: 0, wr: 44, ws: -14, wls: -8 }],
  [0.55, { y: -1.38, hz: 0.1, hb: 10, bend: 40, tw: 0, side: 0, px: -1.05, py: -1.55, pz: 0.85, yaw: -60, pitch: 0, roll: 0, hgt: 0.25, hw: 1, lx: 0.85, ly: -1.7, lz: 0.95, lfy: 10, lfp: -30, lfr: 0, lf: 1, fl: 0.25, fs: 0.9, nx: 34, tL: -4, kL: 92, tR: -10, kR: 96, sL: 12, sR: 12, aL: -10, aR: -10, flo: 0, wr: -14, ws: 58, wlr: -22, wls: 60, wa: 0.15, wq: 0.6 }],
  [0.85, { y: -1.38, bend: 52, nx: 26, nz: 8 }],
  [1.6, { bend: 47, tw: 4, nz: 4, nx: 30 }],
  [2.4, { bend: 53, tw: -3, nz: 10, nx: 26 }],
  [3.2, { y: -1.38, bend: 48, nx: 24, nz: 4, hgt: 0.25, hw: 1, ly: -1.7, lz: 0.95 }],
  [3.75, { y: -0.7, hb: 0, bend: 26, tw: -20, nx: 0, nz: 0, look: 0.6, px: -1.2, py: -1.0, pz: 0.4, pitch: 30, hw: 0, lx: 0.9, ly: -1.1, lz: 0.8, tL: -12, kL: 56, tR: -4, kR: 60, wr: 36, ws: 10, wls: 14, wa: 1.2, wq: 1.6 }],
]);

// Everything she had is spent. She goes down round her own staff and gets her breath back. Counts like 'kneel'.
def('spent', {
  dur: 4.4, hits: [], out: 0.7, marks: [[0.72, 'land'], [3.6, 'rise']],
}, [
  [0.30, { y: 0.5, hz: -0.25, hb: 0, bend: -16, tw: 8, side: 6, nx: -28, ny: 0, nz: 16, look: 0, maw: 0.9, la: 0, px: -0.7, py: -0.3, pz: 0.8, yaw: -8, pitch: 78, roll: 0, hw: 0, lx: 0.7, ly: 0.1, lz: 0.8, lf: 0.6, fl: 0.1, fs: 0.8, wr: 40, ws: -20, wlr: 14, wls: -10, wa: 0.5, wq: 1.6 }],
  [0.74, { y: -1.38, hz: 0, hb: 8, bend: 34, tw: 0, side: 0, nx: 26, ny: 10, nz: 12, maw: 0.5, px: -0.42, py: -0.5, pz: 1.12, yaw: 0, pitch: 89, la: 1, lo: 0.42, er: 14, el: 14, flo: 0, tL: -4, kL: 92, tR: -10, kR: 96, sL: 12, sR: 12, aL: -10, aR: -10, wr: -46, ws: 34, wlr: -30, wls: 40, wa: 0.05, wq: 0.5 }],
  // in, out, in, out
  [1.05, { bend: 26, nx: -2, maw: 0.7, wr: -40, py: -0.44 }], [1.45, { bend: 38, nx: 22, maw: 0.3, wr: -48, py: -0.52 }],
  [1.85, { bend: 27, nx: 0, nz: -8, maw: 0.7, wr: -41, py: -0.44 }], [2.30, { bend: 38, nx: 20, maw: 0.25, wr: -48, py: -0.52 }],
  [2.70, { bend: 28, nx: 2, nz: 6, maw: 0.6, wr: -42, py: -0.45 }], [3.20, { y: -1.38, bend: 36, nx: 14, maw: 0.2, wr: -44, ws: 34, wls: 40, py: -0.5, px: -0.42, pz: 1.12, yaw: 0, pitch: 89, la: 1, lo: 0.42 }],
  [3.75, { y: -0.7, hb: 0, bend: 26, tw: -14, nx: -4, ny: 0, nz: 0, look: 0.6, maw: 0.1, px: -0.6, py: -0.6, pz: 0.8, yaw: -30, pitch: 60, la: 0, lx: 0.9, ly: -0.9, lz: 0.8, tL: -12, kL: 56, tR: -4, kR: 60, wr: 30, ws: 14, wls: 16, wa: 1.2, wq: 1.6 }],
]);

// She finds you delightful.
def('laugh', {
  dur: 1.6, hits: [], out: 0.45, marks: [[0.2, 'laugh']],
}, [
  [0.30, { y: 0.6, bend: -4, tw: 10, la: 0, lx: 0.28, ly: 0.3, lz: 0.72, lfy: -60, lfp: 40, lfr: -170, lf: 1, fl: 0.25, fs: 0.2, nx: -14, nz: 12 }],
  [0.46, { bend: 4, nx: -4, side: 2 }],
  [0.60, { bend: -5, nx: -16, side: -1 }],
  [0.74, { bend: 4, nx: -5, side: 2 }],
  [0.88, { bend: -5, nx: -16 }],
  [1.02, { bend: 3, nx: -6, lx: 0.3, ly: 0.25, lz: 0.75, side: 0 }],
  [1.20, { bend: -2, nx: -8, nz: 6 }],
]);

// ------------------------------------------------------------------------------------------------ CEREMONY

// Down the moonbeam, a proper curtsy, and only then the hook.
def('intro', {
  dur: 6.5, hits: [], turn: [0, 0], out: 0.9, marks: [[1.8, 'land'], [3.4, 'curtsy'], [5.2, 'ready'], [5.5, 'glint']],
}, [
  [0.0, { y: 11, bend: 4, tw: 0, nx: 26, look: 0, la: 0, px: -1.2, py: -1.3, pz: 0.1, yaw: -100, pitch: 18, roll: 0, lx: 1.2, ly: -1.2, lz: 0.1, lfy: 80, lfp: -30, lfr: 0, fl: 0.2, fs: 0.4, wr: 34, ws: 0, wlr: 10, wls: 6, wa: 1.2, wq: 1.3, tL: 4, tR: 12, kL: 10, kR: 30 }],
  [1.2, { y: 3.0, nx: 22 }],
  [1.8, { y: 0.35, bend: 14, nx: 20, wr: 44, ws: -8, wa: 0.7, tL: -12, kL: 26 }],
  [2.1, { y: 0.2, bend: 12 }],
  [2.7, { y: 0.42, bend: 0, tw: 0, nx: 0, look: 0.9, wr: 20, ws: 14, wa: 0.6, wq: 0.9, lx: 1.1, ly: -1.15, lz: 0.5, px: -1.15, py: -1.15, pz: 0.45, yaw: -92, pitch: 30 }],
  // the curtsy: skirt taken out to the side, one knee behind the other, all the way down
  [3.3, { y: 0.1, bend: 8, lx: 1.45, ly: -0.95, lz: 0.35, lfy: 70, lfp: -50, lfr: 0, fl: 0.75, px: -1.45, py: -0.9, pz: 0.25, yaw: -100, pitch: 24, look: 0.6, nx: 6 }],
  [3.95, { y: -0.95, hb: 12, bend: 34, lx: 1.5, ly: -0.65, lz: 0.2, px: -1.5, py: -0.6, pz: 0.1, yaw: -108, pitch: 26, look: 0, nx: 30, nz: 6, tL: -58, kL: 104, tR: 16, kR: 78, sR: -8, flo: 0.2, wr: -2, ws: 44, wlr: -14, wls: 48, wa: 0.15 }],
  [4.35, { y: -0.98, bend: 36, nx: 32, nz: 8 }],
  [5.0, { y: 0.4, hb: 0, bend: 0, nx: 0, nz: 14, look: 1, lx: 0.9, ly: -0.9, lz: 0.8, flo: 1, wr: 18, ws: 18, wls: 22, wa: 0.8, tL: -10, kL: 22, tR: 6, kR: 16, sR: 2, px: -1.0, py: -0.7, pz: 0.8, yaw: -60, pitch: 60 }],
  // takes up the weapon: once round, and still
  [5.45, { y: 0.55, bend: -6, tw: -24, nz: 6, la: 0, px: -0.95, py: 0.1, pz: 0.7, yaw: -50, pitch: 118, roll: 0, wr: 34, ws: 0 }],
  [5.75, { y: 0.35, bend: 14, tw: 6, nz: 0, px: -0.75, py: -1.05, pz: 1.1, yaw: -30, pitch: 30, roll: 10, wr: 4, ws: 36 }],
  [6.0, { px: -0.85, py: -1.1, pz: 0.95, yaw: -34, pitch: 58 }],
]);

// The mask gives. What she kept behind it does not.
def('phase', {
  dur: 5.6, hits: [], turn: [0, 0], out: 0.8, marks: [[0.1, 'crack'], [1.2, 'crack'], [2.0, 'crack'], [2.4, 'unmask'], [2.75, 'roar'], [4.6, 'roarEnd']],
}, [
  [0.18, { y: 0.3, hz: -0.4, bend: -14, tw: 18, side: -8, la: 0, nx: -24, nz: -16, look: 0, px: -1.35, py: -0.4, pz: 0.1, yaw: -110, pitch: 50, lx: 0.55, ly: 0.2, lz: 0.75, lfy: -70, lfp: 60, lfr: -170, lf: 1, fl: 0.2, fs: 1.0, wr: 40, ws: -10, wls: -6 }],
  [0.80, { y: -0.3, hz: -0.5, hb: 8, bend: 36, tw: 10, side: -4, nx: 24, nz: 10, px: -1.1, py: -1.4, pz: 0.7, yaw: -70, pitch: 0, hgt: 0.3, hw: 1, lx: 0.16, ly: 0.18, lz: 0.86, lfy: -30, lfp: 74, lfr: 180, fl: 0.32, fs: 0.8, wr: 0, ws: 50, wls: 52, wa: 0.4, tL: -40, kL: 66, tR: -20, kR: 60 }],
  [1.30, { bend: 42, tw: -12, side: 6, nx: 30, nz: -12, y: -0.45 }],
  [1.80, { bend: 32, tw: 14, side: -6, nx: 22, nz: 14, y: -0.4 }],
  [2.20, { y: -0.6, bend: 48, tw: 0, side: 0, nx: 34, nz: 0, lx: 0.12, ly: 0.05, lz: 0.9, fl: 0.6 }],
  [2.42, { y: 0.1, hb: -4, bend: 8, tw: 30, lx: 1.25, ly: 0.35, lz: 0.6, lfy: 60, lfp: 40, lfr: 100, fl: 0.7, nx: -10, nz: -10, maw: 0.25, hw: 0.5, px: -1.2, py: -1.1, pz: 0.4 }],
  // breath
  [2.74, { y: 0.75, hz: -0.25, hb: -8, bend: -20, tw: 6, nx: -24, nz: 0, maw: 0.35, look: 0, lx: 1.35, ly: -0.2, lz: 0.3, lfr: 60, fl: 0.1, fs: 1.3, px: -1.35, py: -0.7, pz: 0.2, yaw: -88, pitch: 22, hw: 0, wr: 58, ws: 34, wls: 30, wa: 0.4 }],
  // the roar, down at whoever did that
  [3.04, { y: 0.15, hz: 0.45, hb: 6, bend: 30, tw: 0, nx: -4, maw: 1, lx: 1.85, ly: -0.3, lz: -0.55, lfy: 84, lfp: 8, lfr: 0, fl: 0.35, fs: 1.6, px: -1.85, py: -0.3, pz: -0.5, yaw: -100, pitch: 26, hw: 0, wr: 50, ws: -30, wlr: 24, wls: -24, wa: 0.4, wq: 5, tL: 16, tR: 26, kL: 34, kR: 46 }],
  [3.30, { bend: 25, nx: 2, maw: 0.9, side: 4, nz: 9 }],
  [3.62, { bend: 31, nx: -5, maw: 1, side: -4, nz: -9 }],
  [4.00, { bend: 27, nx: 0, maw: 0.93, side: 4, nz: 11 }],
  [4.32, { y: 0.2, bend: 32, nx: -4, maw: 1, side: -3, nz: -7 }],
  [4.60, { y: 0.3, hz: 0.3, hb: 0, bend: 26, nx: -2, side: 0, nz: 0, maw: 0.85 }],
  [4.95, { y: -0.35, bend: 46, nx: -20, maw: 0.45, look: 1, wa: 0.6, wq: 1.5, wr: 24, ws: 44, wlr: 2, wls: 46 }],
]);

// She goes the way everyone's go: one at a time, then all at once.
def('death', {
  dur: 6.5, hits: [], out: 0, hold: true, still: 1, marks: [[0.1, 'crack'], [1.3, 'drop'], [1.75, 'land'], [3.2, 'reach'], [4.9, 'fall'], [5.3, 'land']],
}, [
  [0.20, { y: 0.4, hz: -0.5, bend: -26, tw: 24, side: -10, la: 0, nx: -30, look: 0, maw: 0.9, px: -1.45, py: 0.1, pz: -0.2, yaw: -120, pitch: 60, lx: 1.4, ly: 0.1, lz: 0.1, lfy: 90, lfp: 40, fl: 0, fs: 1.4, wr: 50, ws: -20, wls: -14, wa: 0.3 }],
  [0.90, { y: 0.55, hz: -0.6, bend: -12, tw: -14, side: 8, nx: -14, nz: 10, maw: 0.5, px: -1.3, py: -0.6, pz: 0.3, pitch: 40, lx: 0.4, ly: -0.35, lz: 0.7, lfy: -60, lfp: 40, lfr: -170, fl: 0.4, wr: 26, ws: 24, wls: 30 }],
  [1.40, { y: 0.1, bend: 20, nx: 16, maw: 0.3 }],
  [1.78, { y: -1.38, hz: -0.3, hb: 6, bend: 30, tw: 0, side: 0, px: -1.25, py: -1.5, pz: 0.6, yaw: -84, pitch: 0, hgt: 0.2, hw: 1, flo: 0, tL: -4, kL: 94, tR: -10, kR: 97, sL: 12, sR: 12, aL: -10, aR: -10, wr: -16, ws: 60, wlr: -24, wls: 62, wa: 0.1, wq: 0.5, nx: 24, fr: 0.95 }],
  [2.20, { bend: 38, nx: 28, nz: 6, fr: 0.3 }],
  // one hand still out for it
  [3.10, { bend: 22, tw: -14, nx: -10, nz: -8, maw: 0.2, lx: 0.35, ly: -0.75, lz: 1.5, lfy: -6, lfp: 14, lfr: 175, fl: 0.25, fs: 0.6 }],
  [4.00, { bend: 16, tw: -18, nx: -18, nz: -12, lx: 0.3, ly: -0.45, lz: 1.75, lfp: 30, fl: 0.12 }],
  [4.60, { bend: 20, nx: -8, lx: 0.32, ly: -0.6, lz: 1.65, fl: 0.4 }],
  [5.30, { y: -1.6, hz: 0.1, rx: 0, hb: 30, bend: 78, tw: -20, side: 14, nx: 24, nz: 20, maw: 0.55, lx: 0.5, ly: -1.45, lz: 1.35, lfy: 10, lfp: -8, lfr: 175, fl: 0.3, tL: -20, kL: 110, tR: -26, kR: 112, wr: -26, ws: 70, wls: 74, wa: 0 }],
  [5.60, { bend: 76, nx: 22 }],
  [6.5, { bend: 78, nx: 26, fl: 0.35 }],
]);

// Out of teeth. On her knees, on her staff, and still with a hand out: somebody has to pay.
def('beaten', {
  dur: 2.6, hits: [], out: 0, hold: true, still: 1, marks: [[0.05, 'crack'], [0.62, 'land'], [2.0, 'ask']],
}, [
  [0.16, { y: 0.38, hz: -0.35, bend: -24, tw: 18, side: -6, la: 0, px: -1.35, py: 0.0, pz: 0.1, yaw: -80, pitch: 74, roll: 0, hw: 0, lx: 1.35, ly: 0.05, lz: 0.2, lfy: 90, lfp: 30, lfr: 0, lf: 1, fl: 0, fs: 1.3, nx: -32, nz: 10, look: 0, maw: 0.7, wr: 46, ws: -16, wlr: 20, wls: -10, wa: 0.3 }],
  [0.62, { y: -1.4, hz: 0, hb: 10, bend: 48, tw: 0, side: 4, px: -0.62, py: -0.7, pz: 1.0, yaw: -12, pitch: 78, lx: 0.7, ly: -1.62, lz: 1.05, lfy: 8, lfp: -34, lfr: 0, fl: 0.22, fs: 0.9, nx: 36, nz: 4, maw: 0.3, tL: -4, kL: 93, tR: -10, kR: 97, sL: 12, sR: 12, aL: -10, aR: -10, flo: 0, wr: -18, ws: 60, wlr: -26, wls: 62, wa: 0.1, wq: 0.5 }],
  [1.05, { y: -1.4, bend: 54, side: 6, nx: 40, nz: 10, px: -0.6, py: -0.6, pz: 1.05, pitch: 80, ly: -1.6 }],
  [1.60, { bend: 42, tw: -6, side: 4, nx: 26, nz: 6, lx: 0.6, ly: -1.3, lz: 1.25, lfp: -10 }],
  [2.15, { bend: 27, tw: -16, side: 2, nx: 0, nz: -10, look: 0.75, lx: 0.38, ly: -0.72, lz: 1.5, lfy: -6, lfp: 16, lfr: 176, fl: 0.14, fs: 0.6, maw: 0.22 }],
  [2.60, { y: -1.4, bend: 28, tw: -15, side: 3, nx: 3, nz: -13, look: 0.8, lx: 0.36, ly: -0.76, lz: 1.52, px: -0.6, py: -0.62, pz: 1.05, yaw: -12, pitch: 80, fl: 0.2 }],
]);

// Paid. Nobody ever has before. She looks at it for a while, says thank you properly, and goes home.
def('paid', {
  dur: 7.4, hits: [], out: 0, hold: true, still: 1,
  marks: [[0.35, 'take'], [1.45, 'close'], [2.5, 'rise'], [3.3, 'curtsy'], [5.2, 'dissolve']],
}, [
  [0.35, { la: 0, hw: 0, roll: 0, lx: 0.36, ly: -0.74, lz: 1.52, lfy: -6, lfp: 14, lfr: 176, lf: 1, fl: 0.14, fs: 0.6, look: 0.2, nx: 16, nz: -6 }],
  [0.46, { ly: -0.84, fl: 0.24, look: 0, nx: 26 }],
  [0.68, { ly: -0.74, fl: 0.2 }],
  // closer. it is real
  [1.15, { y: -1.4, bend: 24, tw: -6, lx: 0.24, ly: -0.42, lz: 0.95, lfy: -14, lfp: 30, lfr: 178, fl: 0.24, fs: 0.3, nx: 26, nz: 14, maw: 0.12 }],
  [1.50, { ly: -0.4, lz: 0.92, fl: 0.9, fs: 0.1, nx: 24, nz: 10 }],
  [2.05, { y: -1.4, hb: 10, bend: 18, tw: 0, side: 0, lx: 0.1, ly: -0.24, lz: 0.5, lfy: -72, lfp: 14, lfr: -172, fl: 0.6, nx: 20, nz: 6, maw: 0.0, flo: 0, tL: -4, kL: 93, tR: -10, kR: 97, wr: -10, ws: 52, wls: 56, px: -0.66, py: -0.66, pz: 1.0, yaw: -14, pitch: 80 }],
  [2.85, { y: 0.3, hb: 0, bend: 2, nx: 6, nz: 0, look: 0.7, flo: 1, tL: -10, kL: 24, tR: 6, kR: 18, sL: 2, sR: 2, aL: 6, aR: 4, wr: 18, ws: 20, wlr: 2, wls: 26, wa: 0.7, wq: 0.9, px: -1.0, py: -0.95, pz: 0.75, yaw: -50, pitch: 66, lx: 0.2, ly: -0.3, lz: 0.55 }],
  // the curtsy, slower than the first one
  [3.40, { y: 0.1, bend: 8, lx: 1.45, ly: -0.95, lz: 0.35, lfy: 70, lfp: -50, lfr: 0, fl: 0.75, px: -1.45, py: -0.9, pz: 0.25, yaw: -100, pitch: 24, look: 0.6, nx: 6 }],
  [4.15, { y: -0.98, hb: 12, bend: 36, lx: 1.5, ly: -0.62, lz: 0.2, px: -1.5, py: -0.6, pz: 0.1, yaw: -108, pitch: 26, look: 0, nx: 32, nz: 6, tL: -58, kL: 104, tR: 16, kR: 78, sR: -8, flo: 0.2, wr: -2, ws: 44, wlr: -14, wls: 48, wa: 0.12 }],
  [4.70, { y: -1.0, bend: 38, nx: 34, nz: 9 }],
  [5.35, { y: 0.3, hb: 0, bend: 4, nx: 0, nz: 12, look: 0.9, lx: 1.05, ly: -0.85, lz: 0.7, lfy: 40, lfp: -10, lfr: 90, fl: 0.2, flo: 1, tL: -8, kL: 20, tR: 6, kR: 18, sR: 2, wr: 22, ws: 14, wlr: 4, wls: 18, wa: 0.7, wq: 0.8, px: -1.15, py: -0.9, pz: 0.6, yaw: -80, pitch: 40 }],
  // up the moonbeam
  [6.20, { y: 1.3, hb: -4, bend: -12, nx: -16, nz: 4, look: 0.2, lx: 1.35, ly: -0.3, lz: 0.4, lfy: 70, lfp: 20, lfr: 176, fl: 0.12, fs: 0.8, px: -1.4, py: -0.5, pz: 0.3, yaw: -92, pitch: 26, wr: 40, ws: -8, wlr: 16, wls: 0, wa: 1.0, wq: 0.9, tL: 6, kL: 14, tR: 14, kR: 22 }],
  [7.40, { y: 3.2, hb: -8, bend: -18, nx: -32, nz: 0, look: 0, lx: 1.4, ly: -0.05, lz: 0.3, px: -1.45, py: -0.25, pz: 0.2, pitch: 34, wr: 46, ws: -16, wlr: 22, wls: -8 }],
]);

// You lost it. She holds it up to the moon and is very happy.
def('triumph', {
  dur: 4.0, hits: [], turn: [0, 0.4], out: 0, hold: true, travel: [[0.1, 0], [0.9, 1]], marks: [[1.0, 'close'], [2.0, 'admire'], [3.2, 'laugh']],
}, [
  [0.55, { y: -0.6, bend: 28, la: 0, lx: 0.45, ly: -1.2, lz: 1.5, lfy: 0, lfp: -45, lfr: -20, lf: 1, fl: 0.1, fs: 0.7, look: 0, nx: 16, px: -1.2, py: -0.9, pz: 0.2, yaw: -120, pitch: 40, tL: -60, kL: 90, tR: -10, kR: 80 }],
  [0.95, { y: -1.42, hb: 14, bend: 58, tw: -20, lx: 0.25, ly: -1.62, lz: 1.25, lfp: -62, fl: 0.2, tL: -92, kL: 96, tR: 2, kR: 84, flo: 0, aR: -20, wr: 18, ws: 46, wls: 52, wa: 0.25, px: -1.35, py: -0.75, pz: -0.1, yaw: -138, pitch: 30 }],
  [1.08, { fl: 0.9, fs: 0.1, bend: 57 }],
  [2.0, { y: 0.75, hb: -4, bend: -14, tw: 14, lx: 0.55, ly: 1.15, lz: 0.85, lfy: -10, lfp: 86, lfr: 180, fl: 0.72, nx: -34, ny: 14, nz: -10, flo: 1, tL: 2, kL: 26, tR: 10, kR: 40, aR: 4, px: -1.25, py: -1.0, pz: 0.3, yaw: -96, pitch: 24, wr: 40, ws: -6, wls: 4, wa: 0.7, wq: 0.8 }],
  [3.0, { y: 0.85, bend: -18, ly: 1.2, nx: -38, nz: -18 }],
  [4.0, { y: 0.8, bend: -15, ly: 1.16, nx: -35, nz: -12 }],
]);

// ------------------------------------------------------------------------------------------------ PHASE 2

// The Cleaning: four quick ones, one breath, and the one that counts.
def('flurry', {
  dur: 4.0, turn: [0, 2.5], out: 0.6,
  hits: [{ t0: 0.7, t1: 0.82, part: 'blade' }, { t0: 1.05, t1: 1.17, part: 'blade' }, { t0: 1.4, t1: 1.52, part: 'blade' }, { t0: 1.75, t1: 1.87, part: 'blade' }, { t0: 2.65, t1: 2.85, part: 'blade' }],
  travel: [[0.6, 0], [0.8, 0.16], [0.98, 0.16], [1.15, 0.34], [1.33, 0.34], [1.5, 0.52], [1.68, 0.52], [1.85, 0.68], [2.55, 0.68], [2.8, 1]],
  marks: [[0.45, 'glint'], [0.66, 'swing'], [1.01, 'swing'], [1.36, 'swing'], [1.71, 'swing'], [2.42, 'glint'], [2.6, 'swing']],
}, [
  [0.50, { y: 0.3, hz: -0.2, bend: 10, tw: -60, la: 1, lo: -0.8, px: -1.0, py: -0.5, pz: -0.05, yaw: -130, pitch: 30, roll: 60, hw: 0, hgt: 1.0, maw: 0.5, wr: 34, ws: 10, wls: 16, wa: 0.5 }],
  [0.62, { y: 0.25, tw: -64, yaw: -136, roll: 80, hw: 0.4 }],
  [0.76, { y: -0.3, bend: 34, tw: 0, px: 0.0, py: -1.25, pz: 1.5, yaw: -8, pitch: -20, roll: 90, hw: 1 }],
  [0.84, { tw: 40, px: 0.8, py: -1.1, pz: 1.1, yaw: 88, roll: 92, hw: 1 }],
  [0.95, { y: -0.1, bend: 26, tw: 54, px: 0.9, py: -0.85, pz: 0.7, yaw: 120, pitch: 10, roll: -40, hw: 0.4 }],
  [1.03, { roll: -88, hw: 0.8, yaw: 114 }],
  [1.11, { y: -0.35, bend: 35, tw: 4, px: 0.0, py: -1.25, pz: 1.5, yaw: 8, roll: -90, hw: 1 }],
  [1.19, { tw: -38, px: -0.85, py: -1.1, pz: 1.1, yaw: -84, roll: -92, hw: 1 }],
  [1.31, { y: -0.05, bend: 26, tw: -56, px: -1.0, py: -0.7, pz: 0.4, yaw: -118, pitch: 24, roll: 40, hw: 0.2 }],
  [1.38, { roll: 84, hw: 0.7, yaw: -114 }],
  [1.46, { y: -0.35, bend: 35, tw: 0, px: 0.0, py: -1.25, pz: 1.5, yaw: -4, roll: 90, hw: 1 }],
  [1.54, { tw: 40, px: 0.8, py: -1.1, pz: 1.1, yaw: 86, roll: 92, hw: 1 }],
  [1.65, { y: -0.1, bend: 26, tw: 54, px: 0.9, py: -0.85, pz: 0.7, yaw: 120, pitch: 10, roll: -40, hw: 0.4 }],
  [1.73, { roll: -88, hw: 0.8, yaw: 114 }],
  [1.81, { y: -0.35, bend: 35, tw: 4, px: 0.0, py: -1.25, pz: 1.5, yaw: 8, roll: -90, hw: 1 }],
  [1.89, { tw: -38, px: -0.85, py: -1.1, pz: 1.1, yaw: -84, roll: -92, hw: 1, maw: 0.5 }],
  // the breath
  [2.10, { y: 0.0, hz: -0.2, bend: 16, tw: -50, px: -1.0, py: -0.6, pz: 0.3, yaw: -110, pitch: 40, roll: -30, hw: 0, maw: 0.8 }],
  [2.42, { y: 0.95, hz: -0.4, hb: -6, bend: -22, tw: -20, px: -0.35, py: 0.8, pz: 0.2, yaw: -20, pitch: 142, roll: 10, maw: 1, nx: 10, wr: 50, ws: -14, wlr: 22, wls: -8, tL: 8, kL: 46, tR: 16, kR: 56 }],
  [2.58, { y: 1.0, hz: -0.45, bend: -26, px: -0.3, py: 0.85, pz: 0.14, pitch: 150 }],
  [2.70, { y: 0.3, hz: 0.2, hb: 8, bend: 16, tw: 0, px: -0.1, py: 0.1, pz: 1.55, yaw: 0, pitch: 52, roll: 4 }],
  [2.80, { y: -0.5, hz: 0.45, hb: 14, bend: 50, px: 0.0, py: -1.1, pz: 1.55, yaw: 4, pitch: -16, hgt: 1.0, hw: 1, maw: 0.6, nx: -16, wr: -10, ws: 48, wls: 52, tL: -30, kL: 60, tR: -8, kR: 46 }],
  [3.05, { y: -0.5, hz: 0.4, bend: 48, tw: 4, px: 0.0, py: -1.05, pz: 1.5, hgt: 1.0, hw: 1 }],
  [3.40, { y: -0.3, hz: 0.1, hb: 8, bend: 38, tw: -10, px: -0.5, py: -1.1, pz: 1.1, yaw: -40, pitch: -6, hgt: 1.2, hw: 0.8, la: 0.5, nx: -8 }],
]);

// The Waltz: two full turns, skirts out, hook low.
def('spin', {
  dur: 2.5, hits: [{ t0: 0.7, t1: 1.5, part: 'blade' }], turn: [0, 0.55], out: 0.6,
  travel: [[0.62, 0], [1.5, 1]], marks: [[0.46, 'glint'], [0.68, 'swing'], [1.1, 'swing']],
}, [
  [0.50, { y: 0.45, ry: -50, bend: 0, tw: -56, la: 0, px: -1.15, py: -0.7, pz: -0.1, yaw: -120, pitch: 6, roll: 80, hw: 0.4, hgt: 1.1, lx: 0.4, ly: -0.5, lz: 1.1, lfy: -50, lfp: 20, lfr: 180, fl: 0.2, wr: 24, ws: 20, wls: 20, look: 0, tL: -30, kL: 66 }],
  [0.62, { y: 0.4, ry: -56, tw: -60, yaw: -126, roll: 88, hw: 0.8, hgt: 0.9 }],
  [0.85, { y: -0.35, ry: 60, bend: 14, tw: -20, side: 10, px: -1.5, py: -1.15, pz: 0.65, yaw: -78, pitch: -20, roll: 90, hw: 1, hgt: 0.85, lx: 1.45, ly: -0.55, lz: 0.2, lfy: 80, lfp: 6, lfr: 0, fs: 0.8, wr: 14, ws: 6, wls: 10, tL: -10, kL: 24, tR: 10, kR: 60 }],
  [1.18, { y: -0.4, ry: 420, tw: -14, yaw: -76, hgt: 0.85 }],
  [1.50, { y: -0.35, ry: 690, bend: 16, tw: -4, side: 8, px: -1.4, py: -1.15, pz: 0.85, yaw: -66, roll: 90, hw: 1, hgt: 0.95, look: 0 }],
  [1.72, { y: -0.2, ry: 742, bend: 18, tw: 26, side: 0, px: -0.6, py: -1.1, pz: 1.35, yaw: -10, pitch: -14, hw: 0.8, hgt: 1.2, lx: 1.2, ly: -0.8, lz: 0.4 }],
  [2.0, { y: -0.1, ry: 720, tw: 0, look: 0.8 }],
  [2.5, { ry: 720, look: 1 }],
]);

// Everyone Else's Teeth: head back, and up they go.
def('rain', {
  dur: 2.4, hits: [], turn: [0, 0.5], out: 0.6, marks: [[0.5, 'inhale'], [0.9, 'spit'], [1.15, 'spit'], [1.4, 'spit'], [1.65, 'spit']],
}, [
  [0.55, { y: -0.35, hb: 10, bend: 40, tw: 0, la: 0, nx: 20, look: 0, maw: 0.05, lx: 0.9, ly: -1.1, lz: 0.9, fl: 0.6, px: -1.25, py: -1.1, pz: 0.3, yaw: -110, pitch: 10, wr: 10, ws: 50, wls: 52 }],
  [0.88, { y: 0.55, hb: -12, bend: -34, nx: -52, maw: 1, lx: 1.45, ly: -0.7, lz: -0.1, lfy: 90, lfp: 0, lfr: 180, fl: 0.05, fs: 1.4, px: -1.5, py: -0.7, pz: 0.0, yaw: -110, pitch: 20, wr: 44, ws: -14, wlr: 20, wls: -8, wa: 0.7, wq: 3 }],
  [1.02, { bend: -28, nx: -46, maw: 0.7 }], [1.15, { bend: -35, nx: -54, maw: 1 }],
  [1.28, { bend: -28, nx: -46, maw: 0.7 }], [1.40, { bend: -35, nx: -54, maw: 1 }],
  [1.53, { bend: -28, nx: -46, maw: 0.7 }], [1.66, { y: 0.55, hb: -12, bend: -35, nx: -54, maw: 1, look: 0 }],
  [1.95, { y: 0.1, hb: 0, bend: 6, nx: -10, maw: 0.4, look: 0.5, wa: 0.6, wq: 1.5 }],
]);

// The Scream: everything she has, at the floor.
def('scream', {
  dur: 3.0, hits: [], turn: [0, 0.8], out: 0.6, marks: [[0.45, 'inhale'], [0.8, 'glint'], [1.0, 'roar'], [1.4, 'roar'], [1.8, 'roar'], [2.2, 'roarEnd']],
}, [
  [0.50, { y: 0.4, hz: -0.3, hb: -8, bend: -20, tw: 0, la: 0, nx: -24, maw: 0.2, lx: 0.9, ly: -0.7, lz: 0.4, fl: 0.7, lfy: 20, lfp: 40, lfr: -90, px: -1.2, py: -0.8, pz: 0.3, yaw: -100, pitch: 26, wr: 46, ws: -14, wlr: 20, wls: -8, wa: 0.3 }],
  [0.90, { y: 0.55, hz: -0.4, bend: -28, nx: -30, maw: 0.1 }],
  [1.06, { y: -0.5, hz: 0.4, hb: 14, bend: 40, nx: -26, maw: 1, lx: 1.35, ly: -1.0, lz: 0.1, lfy: 60, lfp: -20, lfr: 0, fl: 0.45, fs: 1.6, px: -1.5, py: -0.9, pz: 0.0, yaw: -110, pitch: 14, wr: 30, ws: -4, wls: 8, wa: 0.7, wq: 6, look: 0.4, tL: -50, kL: 76, tR: -20, kR: 60 }],
  [1.45, { bend: 44, nx: -28, nz: 8, side: 4 }], [1.85, { bend: 40, nx: -26, nz: -8, side: -4 }],
  [2.20, { y: -0.45, hb: 12, bend: 42, nx: -26, nz: 0, side: 0, maw: 0.95, wq: 5 }],
  [2.50, { y: -0.3, hb: 8, bend: 38, nx: 4, maw: 0.4, wa: 0.6, wq: 1.5 }],
]);

// The Mouth: from up there to down here, very fast.
def('bite', {
  dur: 1.1, hits: [{ t0: 0.5, t1: 0.68, part: 'head' }], turn: [0, 0.42], out: 0.35,
  travel: [[0.4, 0], [0.64, 1]], marks: [[0.3, 'glint'], [0.46, 'swing'], [0.62, 'snap']],
}, [
  [0.36, { y: 0.35, hz: -0.6, hb: -8, bend: -16, tw: 14, la: 0, nx: -20, nz: 14, maw: 0.85, look: 1, lx: 1.2, ly: -0.6, lz: 0.2, lfy: 60, lfp: 30, fl: 0.5, fs: 1.2, px: -1.4, py: -0.8, pz: -0.3, yaw: -140, pitch: 14, hw: 0, wr: 40, ws: 0, wls: 4 }],
  [0.44, { hz: -0.68, bend: -20, maw: 1 }],
  [0.56, { y: -1.3, hz: 0.7, hb: 30, bend: 82, tw: 0, nx: -62, nz: 0, maw: 1, look: 0.15, lx: 1.3, ly: -0.5, lz: -0.6, px: -1.45, py: -0.35, pz: -0.7, yaw: -160, pitch: 24, wr: 20, ws: 60, wls: 62, tL: 34, kL: 40, tR: 48, kR: 28 }],
  [0.66, { y: -1.36, hz: 0.9, hb: 32, bend: 84, nx: -58, maw: 0.0 }],
  [0.82, { y: -0.7, hz: 0.5, hb: 12, bend: 52, nx: -34, maw: 0.3, look: 0.6, tL: -20, kL: 50, tR: 4, kR: 40 }],
]);

// And the last one, late, all the way into the linen.
def('bite3', {
  dur: 2.4, hits: [{ t0: 0.85, t1: 1.05, part: 'head' }], turn: [0, 0.74], out: 0.4,
  travel: [[0.74, 0], [1.02, 1]], marks: [[0.6, 'glint'], [0.8, 'swing'], [1.0, 'snap'], [1.04, 'slam'], [2.0, 'free']],
}, [
  [0.45, { y: 0.9, hz: -0.5, hb: -10, bend: -22, tw: -16, la: 0, nx: -24, nz: -18, maw: 0.9, lx: 1.3, ly: -0.2, lz: 0.1, lfy: 80, lfp: 40, fl: 0.4, fs: 1.4, px: -1.45, py: -0.5, pz: -0.2, yaw: -130, pitch: 24, hw: 0, wr: 50, ws: -14, wlr: 24, wls: -8 }],
  [0.76, { y: 1.2, hz: -0.8, bend: -32, nx: -30, maw: 1 }],
  [0.94, { y: -0.6, hz: 0.7, hb: 22, bend: 66, tw: 0, nx: -50, nz: 0, maw: 1, look: 0.1, wr: 10, ws: 62, wls: 64, tL: 0, kL: 60, tR: 14, kR: 50 }],
  [1.04, { y: -1.3, hz: 1.0, hb: 28, bend: 84, nx: -34, maw: 0.7, look: 0, lx: 0.95, ly: -1.35, lz: 0.5, lfy: 20, lfp: -40, lfr: 0, px: -1.35, py: -0.6, pz: -0.4 }],
  [1.16, { y: -1.36, bend: 87, nx: -26, maw: 0.55, flo: 0 }],
  // face in the floor, pushing
  [1.40, { bend: 84, tw: 8, ly: -1.45, lz: 0.6 }], [1.62, { y: -1.36, bend: 88, tw: -8 }], [1.84, { bend: 82, tw: 6, y: -1.3, nx: -24 }],
  [2.06, { y: -0.5, hz: 0.1, hb: 6, bend: 26, tw: 0, nx: -30, nz: 10, maw: 0.5, look: 0.6, flo: 1, wr: 34, ws: 10, wls: 16 }],
]);

// Root Canal: the hook goes in, both hands on the shaft, and she drills.
def('rootcanal', {
  dur: 2.8, hits: [], turn: [0, 0.75], out: 0.5, marks: [[0.6, 'glint'], [0.9, 'slam'], [1.1, 'drill'], [2.2, 'free']],
}, [
  [0.45, { y: 0.9, bend: -10, tw: 0, la: 1, lo: -0.7, px: -0.2, py: 0.35, pz: 0.9, yaw: 0, pitch: 120, roll: 0, hw: 0, wr: 40, ws: -6, wls: 2, nx: 8, maw: 0.6 }],
  [0.72, { y: 1.1, hz: -0.2, bend: -20, px: -0.15, py: 0.7, pz: 0.6, pitch: 140, maw: 0.9 }],
  [0.90, { y: -0.55, hz: 0.3, hb: 12, bend: 46, px: 0.0, py: -0.55, pz: 1.55, pitch: -62, roll: 0, hw: 0, hgt: 0.2, maw: 0.3, nx: -10, wr: -8, ws: 46, wls: 50, tL: -60, kL: 90, tR: -10, kR: 70, sL: 12, sR: 12 }],
  [1.10, { y: -0.6, bend: 48, px: 0.0, py: -0.6, pz: 1.5, pitch: -64, roll: 60, tw: 6 }],
  [1.30, { roll: 210, px: 0.12, pz: 1.45, tw: -6, y: -0.62 }], [1.50, { roll: 390, px: -0.12, pz: 1.55, tw: 6 }],
  [1.70, { roll: 580, px: 0.12, pz: 1.45, tw: -6, y: -0.66 }], [1.90, { roll: 780, px: -0.12, pz: 1.55, tw: 6 }],
  [2.14, { y: -0.6, hb: 12, bend: 46, roll: 990, px: 0.0, py: -0.6, pz: 1.5, pitch: -62, tw: 0, la: 1, maw: 0.7 }],
  [2.36, { y: 0.2, hz: 0, hb: 4, bend: 12, px: -0.4, py: -0.5, pz: 1.2, yaw: -30, pitch: 40, roll: 1080, la: 0.4, maw: 0.4 }],
]);

// ------------------------------------------------------------------------------------------------ GESTURES
// Small things she does with the free hand and the head while nothing else is going on. They lie on top of her
// ordinary bearing and give way to the first clip that comes.
export const GESTURES = {};
function gesture(name, dur, keys, meta) {
  const tracks = {};
  for (const [t, ch] of keys) for (const c in ch) {
    if (!CH[c]) throw new Error(`gesture ${name}: no channel ${c}`);
    (tracks[c] ||= { t: [], v: [] }).t.push(t);
    tracks[c].v.push(ch[c]);
  }
  GESTURES[name] = { name, dur, in: 0.18, out: 0.28, ...meta, tracks };
}
// I know what you do. One finger, left and right.
gesture('wag', 1.45, [
  [0.0, { lx: 1.2, ly: 0.42, lz: 0.85, lfy: 0, lfp: 84, lfr: 0, lf: 1, fl: 0.95, fp: 1, fs: 0, nz: 14, nx: -4, bend: 0, side: -5 }],
  [0.32, { lx: 1.52, lfr: -34, nz: -8 }], [0.54, { lx: 0.92, lfr: 34, nz: 14 }],
  [0.76, { lx: 1.52, lfr: -34, nz: -8 }], [0.98, { lx: 0.92, lfr: 34, nz: 14 }], [1.18, { lx: 1.2, lfr: 0, nz: 4 }],
]);
// Come here, then.
gesture('beckon', 1.6, [
  [0.0, { lx: 0.95, ly: -0.45, lz: 1.9, lfy: 0, lfp: 5, lfr: 180, lf: 1, fl: 0.02, fs: 0.8, nz: -14, bend: 14, side: 5, wr: 16 }],
  [0.35, { fl: 0.02, ly: -0.45, lfp: 5 }], [0.58, { fl: 0.85, ly: 0.1, lz: 1.35, lfp: 80 }], [0.80, { fl: 0.05, ly: -0.45, lz: 1.9, lfp: 5 }],
  [1.02, { fl: 0.85, ly: 0.1, lz: 1.35, lfp: 80 }], [1.25, { fl: 0.1, ly: -0.4, lz: 1.8, lfp: 10 }],
]);
// Not that one: her head goes away from it and her hand waves the smell off.
gesture('shoo', 1.4, [
  [0.0, { bend: -18, hz: -0.35, nx: -14, nz: 20, ny: -22, side: 8, lx: 0.6, ly: 0.35, lz: 1.0, lfy: -30, lfp: 20, lfr: 0, lf: 1, fl: 0.1, fs: 0.6, wr: 24, ws: 44, wls: 46 }],
  [0.33, { lx: 1.6, lfy: 60, lfp: 50 }], [0.55, { lx: 0.5, lfy: -30, lfp: 0 }], [0.77, { lx: 1.6, lfy: 60, lfp: 50 }], [0.98, { lx: 0.5, lfy: -30, lfp: 0 }], [1.18, { lx: 1.2, lfy: 20 }],
]);
// Hers. Nearly.
gesture('fist', 1.25, [
  [0.0, { lx: 0.9, ly: -0.5, lz: 1.5, lfy: 0, lfp: 60, lfr: -90, lf: 1, fl: 0.1, fs: 1.2, bend: 20, nx: 8 }],
  [0.30, { fl: 1, fs: 0, ly: 0.45, lz: 0.85, lx: 1.2, bend: -4, nx: -6, wr: 34, ws: -4, wls: 4 }],
  [0.42, { ly: 0.22 }], [0.54, { ly: 0.5 }], [0.66, { ly: 0.22 }], [0.78, { ly: 0.5 }], [1.0, { ly: 0.0, wr: 14, ws: 20, wls: 26 }],
]);
// Behind her hand, but you may see it.
gesture('giggle', 1.5, [
  [0.0, { nz: 14, nx: -6, bend: 4, y: 0.46, wr: 16, fl: 0.3, fs: 0.1 }],
  [0.28, { y: 0.56, bend: 0 }], [0.40, { y: 0.44, bend: 7 }], [0.52, { y: 0.56, bend: 0 }], [0.64, { y: 0.44, bend: 7 }], [0.76, { y: 0.55, bend: 0 }], [0.88, { y: 0.45, bend: 7 }], [1.0, { y: 0.52, bend: 2, nz: 6 }],
], { veil: [0.0, 1.35] });
// The same thing without a mask to hide it: every tooth she has, up and down.
gesture('chatter', 1.0, [
  [0.0, { nx: -8, nz: 17, bend: -2, maw: 0.7 }],
  [0.16, { maw: 0.05 }], [0.24, { maw: 0.65 }], [0.32, { maw: 0.05 }], [0.40, { maw: 0.65 }], [0.48, { maw: 0.05 }], [0.56, { maw: 0.6 }], [0.64, { maw: 0.05 }], [0.80, { maw: 0.4, nz: -8 }],
]);
// There is one lying there. Her fingers want it before she does.
gesture('itch', 1.1, [
  [0.0, { lx: 0.85, ly: -0.75, lz: 1.55, lfy: 0, lfp: -18, lfr: 0, lf: 1, fl: 0.15, fs: 1.1, bend: 16, nz: 8 }],
  [0.25, { fl: 0.55 }], [0.38, { fl: 0.1 }], [0.52, { fl: 0.6 }], [0.66, { fl: 0.1 }], [0.85, { fl: 0.5, lz: 1.35 }],
]);
// Something foul hit her in the face.
gesture('wipe', 1.0, [
  [0.0, { nx: -18, nz: -20, bend: -10, wr: 30, ws: 6, wls: 10, fl: 0.4, fs: 0.1 }],
  [0.45, { nz: 16, nx: 6 }], [0.70, { nz: -10, bend: 8 }],
], { in: 0.1, veil: [0.05, 0.85] });
// It hurts. It has been hurting for a while.
gesture('ache', 1.9, [
  [0.0, { nz: -20, nx: 14, ny: -8, bend: 18, side: -8, wr: -10, ws: 44, wlr: -18, wls: 46, wa: 0.3, fl: 0.15, fs: 0.1 }],
  [0.5, { bend: 24, nx: 18 }], [0.62, { bend: 16 }], [0.74, { bend: 25 }], [0.86, { bend: 17 }], [1.3, { bend: 20, nz: -25 }],
], { veil: [0.0, 1.75], face: 'cheek' });
// Somebody has just gone through underneath. She picks up her skirts and looks.
gesture('hem', 1.2, [
  [0.0, { y: 0.95, bend: 34, nx: 26, side: -8, lx: 0.95, ly: -1.75, lz: 0.35, lfy: 20, lfp: -60, lfr: 0, lf: 1, fl: 0.9, fs: 0, wr: 40, ws: -8, wls: 0, wa: 1.6, wq: 2.4, tL: -12, kL: 40, tR: -4, kR: 52 }],
  [0.35, { ly: -1.35, side: -12, nz: -10 }], [0.6, { side: 12, nz: 14 }], [0.9, { side: 0, nz: 5, ly: -1.6 }],
], { in: 0.12 });
