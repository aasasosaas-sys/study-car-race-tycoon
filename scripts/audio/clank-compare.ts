/** Writes the synthesised mass damper rattle as a wav (a sequence of hits like a hand-shaken machine) for comparing with a recording. */
import { writeFileSync } from "node:fs";
import { damperVoice, renderClank } from "../../audio/damperClank";
import { PARTS } from "../../game/parts/catalog";

const sr = 48000;
const id = process.argv[3] ?? PARTS.find((p) => p.category === "damper" && damperVoice(p.id))!.id;
const v = damperVoice(id)!;
const out = new Float32Array(sr * 4);
let t = 0.2;
let k = 1;
while (t < 3.8) {
  const c = renderClank(sr, v, k++);
  const g = 0.5 + ((k * 0.37) % 1) * 0.5;
  const o = Math.floor(t * sr);
  for (let i = 0; i < c.length && o + i < out.length; i++) out[o + i] += c[i] * g;
  t += 0.05 + ((k * 0.61) % 1) * 0.2;
}
const pcm = Buffer.alloc(44 + out.length * 2);
pcm.write("RIFF", 0); pcm.writeUInt32LE(36 + out.length * 2, 4); pcm.write("WAVEfmt ", 8);
pcm.writeUInt32LE(16, 16); pcm.writeUInt16LE(1, 20); pcm.writeUInt16LE(1, 22); pcm.writeUInt32LE(sr, 24);
pcm.writeUInt32LE(sr * 2, 28); pcm.writeUInt16LE(2, 32); pcm.writeUInt16LE(16, 34); pcm.write("data", 36); pcm.writeUInt32LE(out.length * 2, 40);
for (let i = 0; i < out.length; i++) pcm.writeInt16LE(Math.round(Math.max(-1, Math.min(1, out[i])) * 32767), 44 + i * 2);
writeFileSync(process.argv[2] ?? "clank.wav", pcm);
console.log(id, v);
