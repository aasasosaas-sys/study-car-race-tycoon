// Print a build sheet for a course (markdown): every piece with length, angle, heights and pillar height,
// plus a plan-view ASCII map and the height profile. Used for docs/courses/*.md.
//   npx tsx scripts/sim/course-sheet.ts athletic-tower
import { COURSES } from "../../game/circuits/catalog";
import { expandSegments, pieceLength } from "../../game/circuits/course";
import { courseGeometry } from "../../game/circuits/geometry";

const id = process.argv[2];
const course = COURSES.find((c) => c.id === id);
if (!course) throw new Error(`unknown course ${id}`);
const g = courseGeometry(course);
const pieces = expandSegments(course.segments);
const f = (n: number, d = 2) => n.toFixed(d);

console.log(`### パーツ接続リスト（${course.name}、1周 ${f(g.lapLength)} m）\n`);
console.log("| # | 種類 | 長さ m | 角度・条件 | 開始 (x, y) m | 高さ 開始→終了 m | 橋脚の高さ m |");
console.log("|---|---|---|---|---|---|---|");
let at = 0;
pieces.forEach((p, i) => {
  const len = pieceLength(p);
  const a = g.poseAt(at + 1e-6);
  const b = g.poseAt(at + len - 1e-6);
  let kind = "";
  let cond = "";
  switch (p.kind) {
    case "straight":
      kind = p.air ? "すき間（路面なし）" : p.rocking ? "ロッキングストレート" : "ストレート";
      break;
    case "slope":
      kind = p.launch ? "着地スロープ（ジャンプ）" : p.gradeDeg > 0 ? "上りスロープ" : "下りスロープ";
      cond = `${f(p.gradeDeg, 1)}°`;
      break;
    case "corner":
      kind = Math.abs(p.angleDeg) === 360 ? "360°らせん" : p.digital ? "デジタルカーブ" : "カーブ";
      cond = `${p.angleDeg > 0 ? "左" : "右"}${Math.abs(p.angleDeg)}° R${f(p.radius)}${p.bankDeg ? ` バンク${p.bankDeg}°` : ""}${p.riseM ? ` 高さ${p.riseM > 0 ? "+" : ""}${f(p.riseM)}` : ""}`;
      break;
    case "wave":
      kind = p.style === "bumps" ? "3連こぶ" : p.style === "washboard" ? "ウォッシュボード" : "ウェーブ";
      cond = `山の高さ ${f(p.amplitude * 1000, 0)}mm × ${Math.round(p.length / p.wavelength)}`;
      break;
  }
  const pillar = Math.max(a.z, b.z) > 0.02 ? `${f(a.z)}〜${f(b.z)}` : "-";
  console.log(`| ${i + 1} | ${kind} | ${f(len)} | ${cond} | (${f(a.x)}, ${f(a.y)}) | ${f(a.z)} → ${f(b.z)} | ${pillar} |`);
  at += len;
});

// plan view: 64 x 28 characters, heights as digits (0 = floor, 1 = ~0.2 m, ...)
const N = 1200;
const pts = Array.from({ length: N }, (_, i) => g.poseAt((i / N) * g.lapLength));
const xs = pts.map((p) => p.x);
const ys = pts.map((p) => p.y);
const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
const W = 64, H = 28;
const grid = Array.from({ length: H }, () => Array(W).fill(" "));
for (const p of pts) {
  const cx = Math.round(((p.x - minX) / (maxX - minX || 1)) * (W - 1));
  const cy = H - 1 - Math.round(((p.y - minY) / (maxY - minY || 1)) * (H - 1));
  const h = Math.min(9, Math.round(p.z / 0.2));
  const cur = grid[cy][cx];
  grid[cy][cx] = cur === " " || Number(cur) < h ? String(h) : cur;
}
const s0 = pts[0];
grid[H - 1 - Math.round(((s0.y - minY) / (maxY - minY || 1)) * (H - 1))][Math.round(((s0.x - minX) / (maxX - minX || 1)) * (W - 1))] = "S";
console.log(`\n### 俯瞰図（X ${f(minX)}〜${f(maxX)} m、Y ${f(minY)}〜${f(maxY)} m。数字＝高さ 0.2 m 単位、S＝スタート）\n`);
console.log("```");
grid.forEach((r) => console.log(r.join("").replace(/\s+$/, "")));
console.log("```");

// height profile along the lap
console.log("\n### 高さの変化（横＝周回距離、縦＝高さ）\n");
console.log("```");
const PW = 72, PH = 10;
const maxZ = Math.max(0.2, ...pts.map((p) => p.z));
const prof = Array.from({ length: PH }, () => Array(PW).fill(" "));
for (let c = 0; c < PW; c++) {
  const z = g.poseAt((c / PW) * g.lapLength).z;
  const r = PH - 1 - Math.round((z / maxZ) * (PH - 1));
  prof[r][c] = "█";
}
prof.forEach((r, i) => console.log(`${f(maxZ * (1 - i / (PH - 1)), 2).padStart(5)} m |${r.join("")}`));
console.log(`        0 m${" ".repeat(PW - 14)}${f(g.lapLength, 1)} m`);
console.log("```");
