import { runOf, type Course, type Segment } from "./course";

/*
 * Original courses built from the kinds of sections used on real Mini 4WD tracks
 * (lane width 115 mm; 20° banks; waves; washboards; slopes; crossover lane-change bridges;
 * jumps). No layout copies a specific official course.
 *
 * Every course must close (checked in tests): the layouts use mirror / 180° symmetry or
 * equal-run replacements so the lap end meets the start exactly.
 */

const RAD = Math.PI / 180;
const run = (len: number, deg: number) => len * Math.cos(deg * RAD);

/** Chicane: right-left-right (net heading 0, shifts the line to the right). */
const chicane = (r: number, a: number): Segment[] => [
  { kind: "corner", radius: r, angleDeg: -a },
  { kind: "corner", radius: r, angleDeg: 2 * a },
  { kind: "corner", radius: r, angleDeg: -a },
];

/** Jump section used on several courses: 12° ramp, 0.9 m landing ramp. */
const JUMP: Segment = { kind: "jump", rampLength: 0.3, rampDeg: 12, landLength: 0.9 };
const JUMP_RUN = run(0.3, 12) + run(0.9, Math.asin((0.3 * Math.sin(12 * RAD)) / 0.9) / RAD);

// ---------------------------------------------------------------------------------------------

const SLOPE_DEG = 8;
const slopeRun = 2 * run(1, SLOPE_DEG); // horizontal length of the up+down slope

/** Starter circuit (~14.3 m): long front straight, two hairpins, a small hill on the back straight. */
export const TRAINING_CIRCUIT: Course = {
  id: "training-circuit",
  name: "トレーニングサーキット",
  description: "ヘアピン4つと小さな坂。まずはここで走らせよう",
  unlockHours: 0,
  segments: [
    { kind: "straight", length: 2.4 },
    { kind: "corner", radius: 0.5, angleDeg: 90 },
    { kind: "straight", length: 1.2 },
    { kind: "corner", radius: 0.5, angleDeg: 90 },
    { kind: "slope", length: 1.0, gradeDeg: SLOPE_DEG },
    { kind: "slope", length: 1.0, gradeDeg: -SLOPE_DEG },
    { kind: "straight", length: 2.4 },
    { kind: "corner", radius: 0.5, angleDeg: 90 },
    { kind: "straight", length: 1.2 },
    { kind: "corner", radius: 0.5, angleDeg: 90 },
    // closes the loop: top run (slopes + straight) == bottom run (2.4 + this)
    { kind: "straight", length: slopeRun },
  ],
};

/**
 * Wave oval: humps on the front straight, a washboard on the back straight, a chicane on each
 * straight (both shift outward, so the 180° turns still meet), one 20° banked turn.
 */
const WAVE_OVAL_STRAIGHT = 3.0;
export const WAVE_OVAL: Course = {
  id: "wave-oval",
  name: "ウェーブオーバル",
  description: "ウェーブで跳ね、ウォッシュボードで減速。軽いマシンは飛びやすい",
  unlockHours: 1,
  segments: [
    { kind: "straight", length: 0.4 },
    { kind: "wave", length: 1.2, amplitude: 0.012, wavelength: 0.4 },
    { kind: "straight", length: 0.3 },
    ...chicane(0.6, 25),
    { kind: "straight", length: WAVE_OVAL_STRAIGHT - 0.4 - 1.2 - 0.3 },
    { kind: "corner", radius: 0.5, angleDeg: 180, bankDeg: 20 },
    { kind: "straight", length: 0.4 },
    { kind: "wave", length: 0.96, amplitude: 0.008, wavelength: 0.12, style: "washboard" },
    { kind: "straight", length: 0.3 },
    ...chicane(0.6, 25),
    { kind: "straight", length: WAVE_OVAL_STRAIGHT - 0.4 - 0.96 - 0.3 },
    { kind: "corner", radius: 0.5, angleDeg: 180 },
  ],
};

/**
 * Cross eight: figure-eight with a crossover lane-change bridge over the start line.
 * Lines through the centre at ±45°, 270° loops of radius R tangent to both (tangent points R from
 * the centre). The bridge is centred on the crossing.
 */
const R8 = 0.6;
const LC = { rampLength: 0.4, rampDeg: 12, bridgeLength: 0.3 };
const lcPad = (2 * R8 - 2 * run(LC.rampLength, LC.rampDeg) - LC.bridgeLength) / 2;
export const CROSS_EIGHT: Course = {
  id: "cross-eight",
  name: "クロスエイト",
  description: "8の字の立体レーンチェンジ。片側は20°バンクの270°ループ",
  unlockHours: 3,
  segments: [
    { kind: "straight", length: R8 },
    { kind: "corner", radius: R8, angleDeg: 270, bankDeg: 20 },
    { kind: "straight", length: lcPad },
    { kind: "lanechange", ...LC },
    { kind: "straight", length: lcPad },
    { kind: "corner", radius: R8, angleDeg: -270 },
    { kind: "straight", length: R8 },
  ],
};

/**
 * Dragon speedway: long straights, 20° banked hairpins, a jump on the front straight and a hill
 * (up, flat top, down) on the back straight. Both straights have the same horizontal run.
 */
const SPEEDWAY_STRAIGHT = 3.6;
export const DRAGON_SPEEDWAY: Course = {
  id: "dragon-speedway",
  name: "ドラゴンスピードウェイ",
  description: "長い直線とジャンプ。速すぎると着地をオーバーして飛び出す",
  unlockHours: 5,
  segments: [
    { kind: "straight", length: 0.6 },
    JUMP,
    { kind: "straight", length: SPEEDWAY_STRAIGHT - 0.6 - JUMP_RUN },
    { kind: "corner", radius: 0.6, angleDeg: 180, bankDeg: 20 },
    { kind: "straight", length: 0.8 },
    { kind: "slope", length: 0.6, gradeDeg: SLOPE_DEG },
    { kind: "straight", length: 0.4 },
    { kind: "slope", length: 0.6, gradeDeg: -SLOPE_DEG },
    { kind: "straight", length: SPEEDWAY_STRAIGHT - 0.8 - 2 * run(0.6, SLOPE_DEG) - 0.4 },
    { kind: "corner", radius: 0.6, angleDeg: 180, bankDeg: 20 },
  ],
};

/**
 * Grand prix: rectangle with every section type. Bottom and top have the same run and the same
 * outward chicane; right and left have the same run (hill vs washboard).
 */
const GP_SIDE_RUN = 0.3 + 2 * run(0.5, SLOPE_DEG) + 0.3 + 0.3;
export const GRAND_PRIX: Course = {
  id: "grand-prix",
  name: "グランプリサーキット",
  description: "ジャンプ・ウェーブ・坂・ウォッシュボード・シケイン。総合力が試される",
  unlockHours: 10,
  segments: [
    { kind: "straight", length: 0.4 },
    JUMP,
    { kind: "straight", length: 0.4 },
    ...chicane(0.55, 30),
    { kind: "straight", length: 0.4 },
    { kind: "corner", radius: 0.5, angleDeg: 90, bankDeg: 20 },
    { kind: "straight", length: 0.3 },
    { kind: "slope", length: 0.5, gradeDeg: SLOPE_DEG },
    { kind: "straight", length: 0.3 },
    { kind: "slope", length: 0.5, gradeDeg: -SLOPE_DEG },
    { kind: "straight", length: 0.3 },
    { kind: "corner", radius: 0.5, angleDeg: 90 },
    { kind: "straight", length: 0.4 },
    // same horizontal run as the jump: 3 humps
    { kind: "wave", length: JUMP_RUN, amplitude: 0.01, wavelength: JUMP_RUN / 3 },
    { kind: "straight", length: 0.4 },
    ...chicane(0.55, 30),
    { kind: "straight", length: 0.4 },
    { kind: "corner", radius: 0.5, angleDeg: 90, bankDeg: 20 },
    { kind: "straight", length: 0.3 },
    { kind: "wave", length: 0.96, amplitude: 0.01, wavelength: 0.12, style: "washboard" },
    { kind: "straight", length: GP_SIDE_RUN - 0.3 - 0.96 },
    { kind: "corner", radius: 0.5, angleDeg: 90 },
  ],
};


// ---------------------------------------------------------------------------------------------
// Hard courses: sections seen on recent official-race layouts and fan-built tracks (big climbs
// with stepped descents, 30°/45°/reverse banks, climbing 360° coils, rolling rise/fall, triple
// humps, gap jumps, rocking straights, digital curves). Original layouts.

/** Pad a straight-ish sequence to a horizontal run (coils excluded: a 360° coil has zero displacement). */
const padTo = (target: number, seq: Segment[]): Segment[] => {
  const pad = target - runOf(seq.filter((s) => !(s.kind === "corner" && Math.abs(s.angleDeg) === 360)));
  if (pad < -1e-9) throw new Error(`section run exceeds ${target}`);
  return [...seq, { kind: "straight", length: pad }];
};

/**
 * Hurricane spiral: triple humps on the front straight, a climbing 360° coil inside the oval on the
 * back straight, a dragon-back jump, then a banked rolling fall back to the ground.
 */
const HS_W = 3.6;
const COIL_RISE = 0.2;
export const HURRICANE_SPIRAL: Course = {
  id: "hurricane-spiral",
  name: "ハリケーンスパイラル",
  description: "3連こぶ・登りの360°コイル・ドラゴンバック・30°バンク・ローリングフォール",
  unlockHours: 15,
  segments: [
    ...padTo(HS_W, [
      { kind: "straight", length: 0.5 },
      { kind: "bumps", length: 0.9, humps: 3, height: 0.035 },
      { kind: "straight", length: 0.6 },
    ]),
    { kind: "corner", radius: 0.6, angleDeg: 180, bankDeg: 30 },
    ...padTo(HS_W, [
      { kind: "straight", length: 0.3 },
      { kind: "corner", radius: 0.45, angleDeg: 360, riseM: COIL_RISE },
      { kind: "straight", length: 0.4 },
      { kind: "jump", rampLength: 0.25, rampDeg: 15, landLength: 0.6 },
    ]),
    { kind: "corner", radius: 0.6, angleDeg: 180, bankDeg: 20, riseM: -COIL_RISE },
  ],
};

/**
 * Eiger climb: a steep 25° climb to a table top, a stepped descent, a 45° glide bank, a gap jump,
 * a rocking straight, waves, digital corners and a reverse-banked corner.
 */
const EIGER_UP = 0.7 * Math.sin(25 * RAD);
const stepDown = (n: number, total: number): Segment[] => {
  const each = total / n;
  const len = each / Math.sin(30 * RAD);
  return Array.from({ length: n }, (_, i) => [
    { kind: "slope", length: len, gradeDeg: -30 } as Segment,
    ...(i < n - 1 ? [{ kind: "straight", length: 0.15 } as Segment] : []),
  ]).flat();
};
const EIGER_BOTTOM: Segment[] = [
  { kind: "straight", length: 0.4 },
  { kind: "slope", length: 0.7, gradeDeg: 25 },
  { kind: "straight", length: 0.6 },
  ...stepDown(3, EIGER_UP),
];
const EIGER_TOP: Segment[] = [
  { kind: "straight", length: 0.3 },
  { kind: "straight", length: 0.9, rocking: true },
  { kind: "straight", length: 0.3 },
  { kind: "wave", length: 0.9, amplitude: 0.012, wavelength: 0.45 },
];
const EIGER_W = Math.max(runOf(EIGER_BOTTOM), runOf(EIGER_TOP)) + 0.3;
const EIGER_RIGHT: Segment[] = [
  { kind: "straight", length: 0.5 },
  { kind: "jump", rampLength: 0.3, rampDeg: 14, landLength: 0.8, gap: 0.2 },
];
const EIGER_H = runOf(EIGER_RIGHT) + 0.5;
export const EIGER_CLIMB: Course = {
  id: "eiger-climb",
  name: "アイガークライム",
  description: "25°の急坂と段差の下り・45°バンク・20cmのすき間ジャンプ・逆バンク",
  unlockHours: 20,
  segments: [
    ...padTo(EIGER_W, EIGER_BOTTOM),
    { kind: "corner", radius: 0.5, angleDeg: 90, bankDeg: 45 },
    ...padTo(EIGER_H, EIGER_RIGHT),
    { kind: "corner", radius: 0.5, angleDeg: 90, digital: true },
    ...padTo(EIGER_W, EIGER_TOP),
    { kind: "corner", radius: 0.5, angleDeg: 90, bankDeg: -10 },
    { kind: "straight", length: EIGER_H },
    { kind: "corner", radius: 0.5, angleDeg: 90, digital: true },
  ],
};

/**
 * Grand finale: figure eight. Climbing coil inside the banked left loop lifts the track, so the
 * middle straight crosses over the start; triple humps and a rocking straight up there; the right
 * loop is a rolling fall through a digital, a reverse-banked and a 45° section; gap jump before the loop.
 */
const GF_R = 1.1;
const GF_RISE = 0.18;
export const GRAND_FINALE: Course = {
  id: "grand-finale",
  name: "グランドフィナーレ",
  description: "全部入りの8の字立体コース。上級者向けの最難関",
  unlockHours: 30,
  segments: [
    ...padTo(GF_R, [{ kind: "straight", length: 0.05 }, { kind: "jump", rampLength: 0.25, rampDeg: 14, landLength: 0.65, gap: 0.15 }]),
    { kind: "corner", radius: GF_R, angleDeg: 120, bankDeg: 30 },
    { kind: "corner", radius: 0.35, angleDeg: 360, riseM: GF_RISE },
    { kind: "corner", radius: GF_R, angleDeg: 150, bankDeg: 30 },
    ...padTo(2 * GF_R, [
      { kind: "straight", length: 0.2 },
      { kind: "straight", length: 0.7, rocking: true },
      { kind: "straight", length: 0.2 },
      { kind: "bumps", length: 0.75, humps: 3, height: 0.03 },
      { kind: "straight", length: 0.3 },
    ]),
    { kind: "corner", radius: GF_R, angleDeg: -90, digital: true, riseM: -GF_RISE / 3 },
    { kind: "corner", radius: GF_R, angleDeg: -90, bankDeg: -10, riseM: -GF_RISE / 3 },
    { kind: "corner", radius: GF_R, angleDeg: -90, bankDeg: 45, riseM: -GF_RISE / 3 },
    ...padTo(GF_R, [{ kind: "wave", length: 0.6, amplitude: 0.008, wavelength: 0.12, style: "washboard" }]),
  ],
};

export const COURSES: Course[] = [TRAINING_CIRCUIT, WAVE_OVAL, CROSS_EIGHT, DRAGON_SPEEDWAY, GRAND_PRIX, HURRICANE_SPIRAL, EIGER_CLIMB, GRAND_FINALE];
