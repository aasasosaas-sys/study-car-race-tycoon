import { runOf, type Course, type Segment } from "./course";
import { courseGeometry } from "./geometry";
import { closeLoop } from "./close";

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
    ...padTo(GF_R, [{ kind: "straight", length: 0.02 }, { kind: "jump", rampLength: 0.25, rampDeg: 16, landLength: 0.55, gap: 0.2 }]),
    { kind: "corner", radius: GF_R, angleDeg: 120, bankDeg: 30 },
    { kind: "corner", radius: 0.35, angleDeg: 360, riseM: GF_RISE },
    { kind: "corner", radius: GF_R, angleDeg: 150, bankDeg: 30 },
    ...padTo(2 * GF_R, [
      { kind: "straight", length: 0.2 },
      { kind: "straight", length: 0.7, rocking: true },
      { kind: "straight", length: 0.2 },
      { kind: "bumps", length: 0.75, humps: 3, height: 0.04 },
      { kind: "straight", length: 0.3 },
    ]),
    { kind: "corner", radius: GF_R, angleDeg: -90, digital: true, riseM: -GF_RISE / 3 },
    { kind: "corner", radius: GF_R, angleDeg: -90, bankDeg: -15, riseM: -GF_RISE / 3 },
    { kind: "corner", radius: GF_R, angleDeg: -90, bankDeg: 45, riseM: -GF_RISE / 3 },
    ...padTo(GF_R, [{ kind: "wave", length: 0.6, amplitude: 0.008, wavelength: 0.12, style: "washboard" }]),
  ],
};


// ---------------------------------------------------------------------------------------------
/**
 * Athletic Tower: an ultra-hard permanent "athletic" course of the kind built at indoor amusement
 * venues (layout reconstructed from a written description, not measured): run-up, a crest that drops
 * steeply straight into a tight corner, a turn-back, a ~40° / 2 m wall climb to ~1.3 m, a short
 * bridge, and a 4-layer spiral tower back down to the home straight.
 *
 * Plan view is a rectangle (all corners 90°, the turn-back is two of them); the 4 × 360° spiral has no
 * net displacement, so it does not affect closure. Two straights are padded to close the loop exactly.
 */
const AT = {
  hillDeg: 40,
  hillLen: 2.0,
  spiralTurns: 4,
  spiralR: 0.42,
  dropDeg: 30,
  dropLen: 0.8,
  kickerDeg: 15,
};
const AT_HILL_RISE = AT.hillLen * Math.sin(AT.hillDeg * RAD);
const AT_KICK_LEN = (AT.dropLen * Math.sin(AT.dropDeg * RAD)) / Math.sin(AT.kickerDeg * RAD);

function athleticSegments(padTop: number, padBack: number): Segment[] {
  return [
    // phase 1: start line, run-up straight and corners (home side, heading +x)
    { kind: "straight", length: 1.6 },
    { kind: "corner", radius: 0.55, angleDeg: 90 },
    { kind: "straight", length: 0.5 },
    { kind: "corner", radius: 0.55, angleDeg: 90 },
    // phase 2: up a kicker to a short crest, steep drop, then a tight corner with no run-out
    { kind: "straight", length: 0.4 + padTop },
    { kind: "slope", length: AT_KICK_LEN, gradeDeg: AT.kickerDeg },
    { kind: "straight", length: 0.3 },
    { kind: "slope", length: AT.dropLen, gradeDeg: -AT.dropDeg },
    { kind: "corner", radius: 0.32, angleDeg: 90 },
    // phase 3: short flat and the second half of the turn-back
    { kind: "straight", length: 0.35 + padBack },
    { kind: "corner", radius: 0.45, angleDeg: 90 },
    { kind: "straight", length: 0.35 },
    // phase 4: ~40°, 2 m wall climb, landing bridge at the top
    { kind: "slope", length: AT.hillLen, gradeDeg: AT.hillDeg },
    { kind: "straight", length: 0.35 },
    // phase 5: 4-layer spiral tower down to the ground (each layer ≈ 0.32 m apart)
    ...Array.from({ length: AT.spiralTurns }, () => ({ kind: "corner", radius: AT.spiralR, angleDeg: 360, bankDeg: 8, riseM: -AT_HILL_RISE / AT.spiralTurns }) as Segment),
    // phase 6: run-out straight; the home straight (start line) continues in the same direction
    { kind: "straight", length: 0.6 },
  ];
}

/**
 * Pad the run-up before the kicker (heading 180°) and the turn-back straight (heading 270°) so the
 * loop closes. The home side (heading 0°) is hill + bridge + spiral + run-out + start straight.
 */
function closeAthletic(): Segment[] {
  const probe = courseGeometry({ id: "probe", name: "", segments: athleticSegments(0, 0) });
  const end = probe.poseAt(probe.lapLength - 1e-9);
  const padTop = end.x;
  const padBack = end.y;
  if (padTop < 0 || padBack < 0) throw new Error(`athletic tower cannot close (${padTop}, ${padBack})`);
  return athleticSegments(padTop, padBack);
}

export const ATHLETIC_TOWER: Course = {
  id: "athletic-tower",
  name: "アスレチックタワー",
  description: "急降下直後のタイトコーナー・40°×2mの壁登り・4層らせんタワー。完走できたら一流",
  unlockHours: 40,
  segments: closeAthletic(),
};


// ---------------------------------------------------------------------------------------------
/**
 * Station-champ 2026 style mock course (fast, stop-and-go; reconstructed from a written description
 * and a reference photo, not measured): long flat straights and an S of two 180° turns, a 20° bank
 * (bank-through), two jump slopes landing on ~4 and ~3 panels, a climb with a two-step drop, and a
 * reverse-swing lane change into the opposite corner. 1 panel ≈ 0.36 m (assumed straight-piece length).
 */
const PANEL = 0.36;
const STEP_H = (0.8 * Math.sin(15 * RAD)) / 2; // two drops of 28°
/**
 * Free-form layout modelled on the reference photo: long straights joined by big hairpins in a zigzag,
 * an S of two 180° turns in the middle, a raised back section on stands (climb, 4-panel jump, banked
 * turn, two-step drop, reverse-swing LC bridge) and a long return straight with the 3-panel jump.
 * Closed automatically back onto the home straight.
 */
const STATION_LAYOUT: Segment[] = [
  // S1: home straight, then two S-bends in the middle of the floor (zigzag like the photo)
  { kind: "straight", length: 2.6 },
  { kind: "corner", radius: 0.5, angleDeg: 180 },
  { kind: "straight", length: 1.0 },
  { kind: "corner", radius: 0.5, angleDeg: -180 },
  { kind: "straight", length: 0.6 },
  { kind: "corner", radius: 0.45, angleDeg: 90 },
  { kind: "corner", radius: 0.45, angleDeg: -90 },
  { kind: "straight", length: 1.2 },
  // S2: banked turn towards the back (bank-through)
  { kind: "corner", radius: 0.55, angleDeg: 90, bankDeg: 20 },
  // S3a: climb onto the stands, 4-panel jump
  { kind: "slope", length: 0.8, gradeDeg: 10 },
  { kind: "straight", length: 0.3 },
  { kind: "jump", rampLength: 0.4, rampDeg: 16, landLength: 4 * PANEL },
  { kind: "straight", length: 0.05 },
  // raised 30° banked turn on the stands
  { kind: "corner", radius: 0.5, angleDeg: 90, bankDeg: 30 },
  // S4: back straight on the stands: climb and the two-step drop
  { kind: "straight", length: 0.4 },
  { kind: "slope", length: 0.8, gradeDeg: 15 },
  { kind: "straight", length: 0.4 },
  { kind: "slope", length: STEP_H / Math.sin(28 * RAD), gradeDeg: -28 },
  { kind: "straight", length: 0.25 },
  { kind: "slope", length: STEP_H / Math.sin(28 * RAD), gradeDeg: -28 },
  { kind: "straight", length: 1.2 },
  { kind: "corner", radius: 0.5, angleDeg: 90, bankDeg: 30 },
  // S5: down from the stands, reverse-swing LC (swing left then right) straight into a LEFT turn
  { kind: "slope", length: 0.8, gradeDeg: -10 },
  { kind: "straight", length: 0.3 },
  { kind: "slope", length: 0.6, gradeDeg: 10 },
  { kind: "corner", radius: 0.38, angleDeg: 30 },
  { kind: "corner", radius: 0.38, angleDeg: -30 },
  { kind: "slope", length: 0.6, gradeDeg: -10 },
  { kind: "straight", length: 0.3 },
  // S3b: long left-hand return straight with the 3-panel jump
  { kind: "jump", rampLength: 0.4, rampDeg: 18, landLength: 3 * PANEL },
  { kind: "straight", length: 0.05 },
];
export const STATION_CHAMP_MOCK: Course = {
  id: "station-champ-mock",
  name: "ステーションチャンプ模擬",
  description: "公式大会風の高速ストップ＆ゴー。バンクスルー・着地4枚/3枚のジャンプ・2段下り・逆ぶりLC",
  unlockHours: 12,
  segments: closeLoop(STATION_LAYOUT, { radius: 0.5, homeStraight: 0.6 }),
};


// ---------------------------------------------------------------------------------------------
/**
 * Blue Line 2015: a big event-style circuit reconstructed from a written description of an on-board
 * run (not measured): blue start straight, quick left-right sequences, a lane-change crossover bridge
 * over the first back straight, waves and up-downs, a 45° glide bank, and a long run back to the line.
 * Laid out freely and closed automatically.
 */
const BLUE_LAYOUT: Segment[] = [
  // S1: blue start straight and the first corners
  { kind: "straight", length: 2.2 },
  { kind: "corner", radius: 0.5, angleDeg: 90 },
  { kind: "straight", length: 0.5 },
  // S2: quick right-left-right and a left hairpin
  { kind: "corner", radius: 0.45, angleDeg: -45 },
  { kind: "corner", radius: 0.45, angleDeg: 90 },
  { kind: "corner", radius: 0.45, angleDeg: -45 },
  { kind: "straight", length: 1.6 },
  { kind: "corner", radius: 0.5, angleDeg: 90 },
  // S3: up-downs: slope pair and a wave section
  { kind: "straight", length: 0.3 },
  { kind: "slope", length: 0.6, gradeDeg: 10 },
  { kind: "slope", length: 0.6, gradeDeg: -10 },
  { kind: "straight", length: 0.3 },
  { kind: "wave", length: 1.5, amplitude: 0.026, wavelength: 0.5 },
  { kind: "straight", length: 0.1 },
  // 45° glide bank, turning back towards the start side
  { kind: "corner", radius: 0.6, angleDeg: 90, bankDeg: 45 },
  { kind: "straight", length: 0.6 },
  { kind: "corner", radius: 0.6, angleDeg: 90, bankDeg: 45 },
  // S2b: long straight back across the field and the lane-change crossover bridge over the climb straight
  { kind: "straight", length: 3.44 },
  { kind: "lanechange", rampLength: 0.45, rampDeg: 12, bridgeLength: 0.4 },
  { kind: "straight", length: 0.3 },
  // S4: outer loop round the right side and back along the bottom to the start
  { kind: "corner", radius: 0.5, angleDeg: -90 },
  { kind: "straight", length: 2.6 },
  { kind: "corner", radius: 0.5, angleDeg: -90 },
  { kind: "straight", length: 2.0 },
];
export const BLUE_LINE_2015: Course = {
  id: "blue-line-2015",
  name: "ブルーラインサーキット",
  description: "大会風の高速周回。連続切り返し・立体レーンチェンジ・ウェーブ・45°グライドバンク",
  unlockHours: 8,
  segments: closeLoop(BLUE_LAYOUT, { radius: 0.5, homeStraight: 0.6 }),
};


// ---------------------------------------------------------------------------------------------
// Rebuilt for the body physics (2026-11-30): free-form layouts closed automatically.

/** Starter circuit: long straight, a hairpin, an S and a gentle hill. Anyone finishes. */
export const TRAINING_CIRCUIT: Course = {
  id: "training-circuit",
  name: "トレーニングサーキット",
  description: "ヘアピン・S字・ゆるい丘。まずはここで走らせよう",
  unlockHours: 0,
  segments: closeLoop(
    [
      { kind: "straight", length: 2.2 },
      { kind: "corner", radius: 0.6, angleDeg: 180 },
      { kind: "straight", length: 0.6 },
      { kind: "corner", radius: 0.55, angleDeg: -90 },
      { kind: "corner", radius: 0.55, angleDeg: 90 },
      { kind: "straight", length: 0.8 },
      { kind: "slope", length: 0.6, gradeDeg: 6 },
      { kind: "straight", length: 0.2 },
      { kind: "slope", length: 0.6, gradeDeg: -6 },
      { kind: "straight", length: 0.4 },
      { kind: "corner", radius: 0.6, angleDeg: 180 },
    ],
    { radius: 0.6, homeStraight: 0.6 },
  ),
};

/** Wave oval: humps, a banked hairpin, washboard, an S chicane. Fast light machines start to bounce. */
export const WAVE_OVAL: Course = {
  id: "wave-oval",
  name: "ウェーブオーバル",
  description: "ウェーブで跳ね、ウォッシュボードで減速、S字で切り返す",
  unlockHours: 1,
  segments: closeLoop(
    [
      { kind: "straight", length: 0.5 },
      { kind: "straight", length: 0.65 },
      { kind: "wave", length: 1.2, amplitude: 0.017, wavelength: 0.4 },
      { kind: "straight", length: 0.25 },
      { kind: "corner", radius: 0.55, angleDeg: 180, bankDeg: 20 },
      { kind: "straight", length: 0.3 },
      { kind: "wave", length: 0.96, amplitude: 0.008, wavelength: 0.12, style: "washboard" },
      { kind: "straight", length: 0.4 },
      { kind: "corner", radius: 0.42, angleDeg: -60 },
      { kind: "corner", radius: 0.42, angleDeg: 120 },
      { kind: "corner", radius: 0.42, angleDeg: -60 },
      { kind: "straight", length: 0.6 },
      { kind: "corner", radius: 0.55, angleDeg: 180 },
    ],
    { radius: 0.55, homeStraight: 0.6 },
  ),
};

/** Dragon speedway: two jumps, banked double corner, a hill and a hairpin S. */
export const DRAGON_SPEEDWAY: Course = {
  id: "dragon-speedway",
  name: "ドラゴンスピードウェイ",
  description: "ジャンプ2つ・バンクの連続コーナー・丘・ヘアピンS。速すぎると着地で跳ねる",
  unlockHours: 5,
  segments: closeLoop(
    [
      { kind: "straight", length: 0.6 },
      { kind: "jump", rampLength: 0.3, rampDeg: 17, landLength: 0.8 },
      { kind: "straight", length: 0.2 },
      { kind: "straight", length: 0.5 },
      { kind: "corner", radius: 0.6, angleDeg: 90, bankDeg: 20 },
      { kind: "straight", length: 0.4 },
      { kind: "corner", radius: 0.6, angleDeg: 90, bankDeg: 20 },
      { kind: "straight", length: 0.5 },
      { kind: "slope", length: 0.6, gradeDeg: 8 },
      { kind: "straight", length: 0.3 },
      { kind: "slope", length: 0.6, gradeDeg: -8 },
      { kind: "straight", length: 0.4 },
      { kind: "corner", radius: 0.5, angleDeg: -90 },
      { kind: "corner", radius: 0.5, angleDeg: 180 },
      { kind: "corner", radius: 0.5, angleDeg: -90 },
      { kind: "straight", length: 0.6 },
      { kind: "jump", rampLength: 0.3, rampDeg: 19, landLength: 0.7 },
      { kind: "straight", length: 0.05 },
      { kind: "corner", radius: 0.6, angleDeg: 90 },
    ],
    { radius: 0.6, homeStraight: 0.6 },
  ),
};

/** Grand prix: every basic section in a long technical lap. */
export const GRAND_PRIX: Course = {
  id: "grand-prix",
  name: "グランプリサーキット",
  description: "ジャンプ・シケイン・坂・ウェーブ・ヘアピンS・ウォッシュボード・デジタル。総合力",
  unlockHours: 10,
  segments: closeLoop(
    [
      { kind: "straight", length: 0.4 },
      { kind: "jump", rampLength: 0.3, rampDeg: 17, landLength: 0.7 },
      { kind: "straight", length: 0.05 },
      ...chicane(0.42, 30),
      { kind: "straight", length: 0.4 },
      { kind: "corner", radius: 0.5, angleDeg: 90, bankDeg: 20 },
      { kind: "straight", length: 0.3 },
      { kind: "slope", length: 0.5, gradeDeg: 12 },
      { kind: "straight", length: 0.3 },
      { kind: "slope", length: 0.5, gradeDeg: -12 },
      { kind: "straight", length: 0.3 },
      { kind: "corner", radius: 0.5, angleDeg: 90 },
      { kind: "straight", length: 0.3 },
      { kind: "wave", length: 1.2, amplitude: 0.018, wavelength: 0.4 },
      { kind: "straight", length: 0.08 },
      { kind: "corner", radius: 0.5, angleDeg: -90 },
      { kind: "corner", radius: 0.5, angleDeg: 180 },
      { kind: "corner", radius: 0.5, angleDeg: -90 },
      { kind: "straight", length: 0.5 },
      { kind: "corner", radius: 0.5, angleDeg: 90, bankDeg: 20 },
      { kind: "wave", length: 0.96, amplitude: 0.008, wavelength: 0.12, style: "washboard" },
      { kind: "straight", length: 0.93 },
      { kind: "corner", radius: 0.5, angleDeg: 90, digital: true },
    ],
    { radius: 0.5, homeStraight: 0.6 },
  ),
};

/** Hurricane spiral: triple humps, 30° banked hairpin, climbing coil, dragon-back, rolling fall. */
export const HURRICANE_SPIRAL: Course = {
  id: "hurricane-spiral",
  name: "ハリケーンスパイラル",
  description: "3連こぶ・登りの360°コイル・ドラゴンバック・30°バンク・ローリングフォール",
  unlockHours: 15,
  segments: closeLoop(
    [
      { kind: "straight", length: 0.5 },
      { kind: "bumps", length: 0.9, humps: 3, height: 0.025 },
      { kind: "straight", length: 0.8 },
      { kind: "corner", radius: 0.6, angleDeg: 180, bankDeg: 30 },
      { kind: "straight", length: 0.3 },
      { kind: "corner", radius: 0.45, angleDeg: 360, riseM: 0.2 },
      { kind: "straight", length: 0.4 },
      { kind: "jump", rampLength: 0.25, rampDeg: 13, landLength: 0.7 },
      { kind: "straight", length: 0.3 },
      { kind: "corner", radius: 0.5, angleDeg: -90 },
      { kind: "corner", radius: 0.5, angleDeg: 90 },
      { kind: "straight", length: 0.3 },
      { kind: "corner", radius: 0.6, angleDeg: 180, bankDeg: 20, riseM: -0.2 },
      { kind: "straight", length: 0.5 },
    ],
    { radius: 0.6, homeStraight: 0.6 },
  ),
};

const EIGER_UP = 0.7 * Math.sin(25 * RAD);
const stepDown = (n: number, total: number): Segment[] => {
  const each = total / n;
  const len = each / Math.sin(30 * RAD);
  return Array.from({ length: n }, (_, i) => [
    { kind: "slope", length: len, gradeDeg: -30 } as Segment,
    ...(i < n - 1 ? [{ kind: "straight", length: 0.2 } as Segment] : []),
  ]).flat();
};
/** Eiger climb: steep 25° climb, stepped descent, 45° glide bank, gap jump, rocking straight, reverse bank. */
export const EIGER_CLIMB: Course = {
  id: "eiger-climb",
  name: "アイガークライム",
  description: "25°の急坂と段差の下り・45°バンク・すき間ジャンプ・ロッキング・逆バンク",
  unlockHours: 20,
  segments: closeLoop(
    [
      { kind: "straight", length: 0.4 },
      { kind: "slope", length: 0.7, gradeDeg: 25 },
      { kind: "straight", length: 0.6 },
      ...stepDown(3, EIGER_UP),
      { kind: "straight", length: 0.4 },
      { kind: "corner", radius: 0.5, angleDeg: 90, bankDeg: 45 },
      { kind: "straight", length: 0.5 },
      { kind: "jump", rampLength: 0.3, rampDeg: 15, landLength: 0.8, gap: 0.25 },
      { kind: "straight", length: 0.5 },
      { kind: "corner", radius: 0.5, angleDeg: 90, digital: true },
      { kind: "straight", length: 0.9, rocking: true },
      { kind: "straight", length: 0.3 },
      { kind: "wave", length: 0.9, amplitude: 0.012, wavelength: 0.45 },
      { kind: "straight", length: 0.3 },
      { kind: "corner", radius: 0.55, angleDeg: 90, bankDeg: -10 },
      { kind: "straight", length: 0.3 },
      { kind: "corner", radius: 0.5, angleDeg: 90 },
    ],
    { radius: 0.55, homeStraight: 0.6 },
  ),
};

export const COURSES: Course[] = [TRAINING_CIRCUIT, WAVE_OVAL, CROSS_EIGHT, DRAGON_SPEEDWAY, GRAND_PRIX, HURRICANE_SPIRAL, EIGER_CLIMB, GRAND_FINALE, ATHLETIC_TOWER, STATION_CHAMP_MOCK, BLUE_LINE_2015];
