/**
 * Shrinks the deployed GLB models with Meshopt compression (EXT_meshopt_compression).
 *
 *   npm run models:compress            # every machine LOD0/1/2 and venue prop
 *   node scripts/optimize-models/compress-glb.mjs path/to/a.glb ...
 *
 * Safe for this game's code:
 *  - POSITION stays float. Quantizing positions would move the dequantization into the node transforms,
 *    and the app reads node positions / scales (wheel axles, rollers, dampers, part swaps).
 *  - only NORMAL (8 bit) and TEXCOORD in [0,1] (16 bit) are quantized; node names and transforms are untouched.
 *  - files already compressed are skipped, so it can run after every Blender export.
 * drei's useGLTF decodes Meshopt by default (MeshoptDecoder), no app change needed.
 * The ultra models (PC only, not deployed) are left as they are.
 */
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS, EXTMeshoptCompression } from "@gltf-transform/extensions";
import { quantize, reorder } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";

await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ "meshopt.encoder": MeshoptEncoder, "meshopt.decoder": MeshoptDecoder });

function defaultTargets() {
  const out = [];
  const machines = "public/models/machines";
  for (const d of readdirSync(machines)) {
    const dir = join(machines, d);
    if (!statSync(dir).isDirectory()) continue;
    for (const f of readdirSync(dir)) if (/^machine-lod[012]\.glb$/.test(f) || (f.endsWith(".glb") && !f.includes("ultra") && !f.startsWith("machine-"))) out.push(join(dir, f));
  }
  for (const f of readdirSync("public/models/props")) if (f.endsWith(".glb")) out.push(join("public/models/props", f));
  return out;
}

const targets = process.argv.slice(2).length ? process.argv.slice(2) : defaultTargets();
let before = 0;
let after = 0;
for (const file of targets) {
  const size0 = statSync(file).size;
  const doc = await io.read(file);
  if (doc.getRoot().listExtensionsUsed().some((e) => e.extensionName === "EXT_meshopt_compression")) {
    continue;
  }
  await doc.transform(
    reorder({ encoder: MeshoptEncoder, target: "size" }),
    quantize({ pattern: /^(NORMAL|TEXCOORD_\d+)$/, quantizeNormal: 8, quantizeTexcoord: 16 }),
  );
  doc
    .createExtension(EXTMeshoptCompression)
    .setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
  await io.write(file, doc);
  const size1 = statSync(file).size;
  before += size0;
  after += size1;
  console.log(`${file}: ${(size0 / 1024).toFixed(0)} KB -> ${(size1 / 1024).toFixed(0)} KB`);
}
if (before) console.log(`total ${(before / 1048576).toFixed(1)} MB -> ${(after / 1048576).toFixed(1)} MB`);
else console.log("nothing to compress (all done already)");
