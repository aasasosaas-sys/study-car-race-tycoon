/** Writes the corner sounds (audio/cornerSounds.ts) for a few corners at 4 m/s, r = 0.5 m, as a wav to listen to offline. */
import { writeFileSync } from "node:fs";
import { renderScrape, renderWallHit } from "../../audio/cornerSounds";

const sr = 48000;
const out = new Float32Array(sr * 5);
const scrape = renderScrape(sr, 3);
const v = 4, r = 0.5;
const load = Math.min(1.3, (v * v) / r / 9.81 / 2.5);
const add = (d: Float32Array, at: number, g: number) => { const o = Math.floor(at * sr); for (let i = 0; i < d.length && o + i < out.length; i++) out[o + i] += d[i] * g; };
for (const [a, b] of [[0.4, 1.3], [1.8, 2.9], [3.4, 4.6]]) {
  add(renderWallHit(sr, Math.floor(a * 10)), a, Math.min(1, 0.25 + v / 5));
  const lvl = (0.15 + 0.85 * load) * 0.9;
  for (let i = Math.floor(a * sr), k = 0; i < b * sr; i++, k++) {
    const fade = Math.min(1, k / (0.02 * sr), (b * sr - i) / (0.05 * sr));
    out[i] += scrape[k % scrape.length] * lvl * fade;
  }
  for (let t = a + 0.36 / v * 0.5; t < b; t += 0.36 / v) add(renderWallHit(sr, Math.floor(t * 100), 1), t, 0.12 + 0.3 * load);
}
const pcm = Buffer.alloc(44 + out.length * 2);
pcm.write("RIFF", 0); pcm.writeUInt32LE(36 + out.length * 2, 4); pcm.write("WAVEfmt ", 8);
pcm.writeUInt32LE(16, 16); pcm.writeUInt16LE(1, 20); pcm.writeUInt16LE(1, 22); pcm.writeUInt32LE(sr, 24);
pcm.writeUInt32LE(sr * 2, 28); pcm.writeUInt16LE(2, 32); pcm.writeUInt16LE(16, 34); pcm.write("data", 36); pcm.writeUInt32LE(out.length * 2, 40);
let pk = 0; for (const x of out) pk = Math.max(pk, Math.abs(x));
for (let i = 0; i < out.length; i++) pcm.writeInt16LE(Math.round(Math.max(-1, Math.min(1, out[i])) * 32767), 44 + i * 2);
writeFileSync(process.argv[2] ?? "corner.wav", pcm);
console.log("peak", pk.toFixed(2));
