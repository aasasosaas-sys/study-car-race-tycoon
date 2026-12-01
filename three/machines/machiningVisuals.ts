/**
 * Show hands-on body work on a machine model (works on a CLONED scene):
 *  - holes: the body materials discard fragments inside each drilled cylinder (real see-through holes,
 *    no fragile mesh booleans on the open body shell); faces are double-sided so the inside shows
 *  - spray / pen / sanding marks: decals projected onto the body, merged into a few meshes
 * Operations are stored in the machine root's space; holes follow the root every frame (`update`).
 */
import * as THREE from "three";
import { DecalGeometry } from "three/examples/jsm/geometries/DecalGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { SHELL, type MachineWork, type WorkOp } from "@/game/custom/machining";

const MAX_HOLES = SHELL.maxHoles;

function radialTexture(soft: boolean) {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  if (soft) {
    grad.addColorStop(0, "rgba(255,255,255,0.9)");
    grad.addColorStop(0.6, "rgba(255,255,255,0.45)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
  } else {
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(0.85, "rgba(255,255,255,1)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
  }
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Body meshes of a machine (the "Body" node and everything under it). */
export function bodyMeshes(root: THREE.Object3D): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    let a: THREE.Object3D | null = o;
    while (a && a !== root) {
      if (/^Body/.test(a.name)) {
        out.push(mesh);
        return;
      }
      a = a.parent;
    }
  });
  return out;
}

interface HoleUniforms {
  uHoles: { value: THREE.Vector4[] };
  uHoleN: { value: THREE.Vector3[] };
  uHoleCount: { value: number };
}

function holeShader(mat: THREE.Material, u: HoleUniforms) {
  mat.side = THREE.DoubleSide;
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    prev?.call(mat, shader, renderer);
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vMachWPos;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvMachWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
varying vec3 vMachWPos;
uniform vec4 uHoles[${MAX_HOLES}];
uniform vec3 uHoleN[${MAX_HOLES}];
uniform int uHoleCount;`,
      )
      .replace(
        "void main() {",
        `void main() {
  for (int i = 0; i < ${MAX_HOLES}; i++) {
    if (i >= uHoleCount) break;
    vec3 d = vMachWPos - uHoles[i].xyz;
    float a = dot(d, uHoleN[i]);
    vec3 radial = d - a * uHoleN[i];
    if (abs(a) < 0.009 && dot(radial, radial) < uHoles[i].w * uHoles[i].w) discard;
  }`,
      );
  };
  mat.customProgramCacheKey = () => `machining-holes-${MAX_HOLES}`;
  mat.needsUpdate = true;
}

export interface MachiningVisual {
  /** refresh hole positions from the root's current transform (call every frame for moving machines) */
  update(): void;
  /** add one operation incrementally (editor) */
  add(op: WorkOp): void;
  dispose(): void;
}

export function applyMachining(root: THREE.Object3D, work: MachineWork | undefined): MachiningVisual {
  const bodies = bodyMeshes(root);
  const u: HoleUniforms = {
    uHoles: { value: Array.from({ length: MAX_HOLES }, () => new THREE.Vector4()) },
    uHoleN: { value: Array.from({ length: MAX_HOLES }, () => new THREE.Vector3(0, 1, 0)) },
    uHoleCount: { value: 0 },
  };
  // clone body materials, then patch them (the originals come back on dispose, so applying again is safe)
  const originals = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
  for (const mesh of bodies) {
    originals.set(mesh, mesh.material);
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const cloned = mats.map((m) => {
      const c = m.clone();
      holeShader(c, u);
      return c;
    });
    mesh.material = Array.isArray(mesh.material) ? cloned : cloned[0];
  }
  const holes: { p: THREE.Vector3; n: THREE.Vector3; r: number }[] = [];
  const decalGroup = new THREE.Group();
  decalGroup.name = "MachiningDecals";
  root.add(decalGroup);
  const shell = root.getObjectByName("Body") ?? null;
  const texSoft = radialTexture(true);
  const texHard = radialTexture(false);
  const matFor = (soft: boolean, sand: boolean) => {
    const m = new THREE.MeshStandardMaterial({
      map: soft ? texSoft : texHard,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      roughness: sand ? 0.95 : 0.45,
      metalness: sand ? 0 : 0.15,
    });
    holeShader(m, u);
    return m;
  };
  const mats = { soft: matFor(true, false), hard: matFor(false, false), sand: matFor(true, true) };
  const pending: Record<"soft" | "hard" | "sand", THREE.BufferGeometry[]> = { soft: [], hard: [], sand: [] };
  const merged: Record<string, THREE.Mesh | null> = { soft: null, hard: null, sand: null };
  const raycaster = new THREE.Raycaster();

  // decals are built in the root's space with the root at identity
  const rootInv = new THREE.Matrix4();
  const decal = (op: WorkOp) => {
    root.updateMatrixWorld(true);
    rootInv.copy(root.matrixWorld).invert();
    const p = new THREE.Vector3(...op.p).applyMatrix4(root.matrixWorld);
    const n = new THREE.Vector3(...op.n).transformDirection(root.matrixWorld);
    // the body mesh under the point
    raycaster.set(p.clone().addScaledVector(n, 0.01), n.clone().negate());
    raycaster.far = 0.03;
    const hit = raycaster.intersectObjects(bodies, false)[0];
    const target = (hit?.object as THREE.Mesh) ?? bodies[0];
    if (!target) return;
    const orient = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), n));
    const size = new THREE.Vector3(op.r * 2, op.r * 2, 0.012);
    const geo = new DecalGeometry(target, hit?.point ?? p, orient, size);
    if (!geo.attributes.position || geo.attributes.position.count === 0) return;
    geo.applyMatrix4(rootInv);
    const color = new THREE.Color(op.t === "paint" ? op.color : "#d7dce3");
    const cols = new Float32Array(geo.attributes.position.count * 3);
    for (let i = 0; i < cols.length; i += 3) {
      cols[i] = color.r;
      cols[i + 1] = color.g;
      cols[i + 2] = color.b;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(cols, 3));
    if (geo.index) geo.toNonIndexed();
    const kind = op.t === "sand" ? "sand" : op.t === "paint" && !op.soft ? "hard" : "soft";
    pending[kind].push(geo);
  };
  const flush = () => {
    for (const k of ["soft", "hard", "sand"] as const) {
      if (!pending[k].length) continue;
      const parts = merged[k] ? [merged[k]!.geometry, ...pending[k]] : pending[k];
      const geo = mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)), false);
      pending[k].forEach((g) => g.dispose());
      pending[k] = [];
      if (!geo) continue;
      if (merged[k]) {
        merged[k]!.geometry.dispose();
        merged[k]!.geometry = geo;
      } else {
        const mesh = new THREE.Mesh(geo, mats[k]);
        mesh.renderOrder = k === "sand" ? 1 : 2;
        merged[k] = mesh;
        decalGroup.add(mesh);
      }
    }
  };
  const update = () => {
    // the paint / sanding marks sit on the body shell: hidden with it ("ボディなし")
    decalGroup.visible = shell ? shell.visible : true;
    root.updateMatrixWorld(true);
    holes.forEach((h, i) => {
      const w = h.p.clone().applyMatrix4(root.matrixWorld);
      const n = h.n.clone().transformDirection(root.matrixWorld);
      // scale of the root (should be 1) applied to the radius
      const s = new THREE.Vector3().setFromMatrixScale(root.matrixWorld).x;
      u.uHoles.value[i].set(w.x, w.y, w.z, h.r * s);
      u.uHoleN.value[i].copy(n);
    });
    u.uHoleCount.value = holes.length;
  };
  const add = (op: WorkOp) => {
    if (op.t === "drill") {
      if (holes.length < MAX_HOLES) holes.push({ p: new THREE.Vector3(...op.p), n: new THREE.Vector3(...op.n).normalize(), r: op.r });
    } else decal(op);
  };
  for (const op of work?.ops ?? []) add(op);
  flush();
  update();
  return {
    update,
    add: (op) => {
      add(op);
      flush();
      update();
    },
    dispose: () => {
      for (const [mesh, mat] of originals) {
        const cur = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        cur.forEach((m) => m.dispose());
        mesh.material = mat;
      }
      Object.values(merged).forEach((m) => m?.geometry.dispose());
      Object.values(mats).forEach((m) => m.dispose());
      texSoft.dispose();
      texHard.dispose();
      root.remove(decalGroup);
    },
  };
}
