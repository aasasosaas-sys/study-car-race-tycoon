/**
 * Make the 3D machine show its equipped parts. Works on a CLONED scene (materials are cloned before
 * they are recoloured, so the useGLTF cache stays untouched).
 *
 * Model convention (all machines share it): glTF y-up, +x forward, Blender +Y (left) = three -z.
 * Nodes: Tire_/Wheel_{FL,FR,RL,RR}, Roller_{FL,FR,RL,RR} (children rotate), Motor, Gearbox,
 * Battery_Left/Right. Base tyre diameter 26 mm.
 */
import { damperKind, massDampersOf } from "../../game/parts/dampers";
import * as THREE from "three";
import { getPart } from "@/game/parts/catalog";
import type { Equipped } from "@/game/parts/build";

const BASE_TIRE_MM = 26;
/** Roller size relative to the modelled roller */
const ROLLER_SCALE: Record<string, number> = {
  "roller-plastic": 0.72,
  "roller-bearing": 0.85,
  "roller-alu-ring": 0.85,
  "roller-2stage": 1,
  "roller-plastic-19": 1.12,
  "roller-wide": 1.12,
  "roller-low-friction": 1.12,
};
const ROLLER_LOOK: Record<string, { color: string; metal: number; rough: number }> = {
  "roller-plastic": { color: "#f2f2ee", metal: 0, rough: 0.55 },
  "roller-bearing": { color: "#1b1d22", metal: 0.3, rough: 0.4 },
  "roller-alu-ring": { color: "#d5d9de", metal: 0.75, rough: 0.35 },
  "roller-2stage": { color: "#3d7bff", metal: 0.7, rough: 0.35 },
  "roller-plastic-19": { color: "#f2f2ee", metal: 0, rough: 0.55 },
  "roller-wide": { color: "#e3e6ea", metal: 0.75, rough: 0.3 },
  "roller-low-friction": { color: "#b5ad9f", metal: 0.75, rough: 0.3 },
};
const TIRE_LOOK: Record<string, { tire: string; wheel: string; rough: number }> = {
  "tire-standard": { tire: "#121315", wheel: "#e9ebef", rough: 0.85 },
  "tire-low": { tire: "#121315", wheel: "#8b9099", rough: 0.85 },
  "tire-low-hard": { tire: "#6d7178", wheel: "#15171b", rough: 0.6 },
  "tire-hard": { tire: "#9aa0a8", wheel: "#15171b", rough: 0.55 },
  "tire-sponge": { tire: "#3a3d42", wheel: "#2f6bff", rough: 1 },
  "tire-large": { tire: "#121315", wheel: "#c4c8cf", rough: 0.85 },
  "tire-large-hard": { tire: "#5c6066", wheel: "#c9a227", rough: 0.55 },
  "tire-xl": { tire: "#0e0f11", wheel: "#22252b", rough: 0.9 },
};
const MOTOR_COLOR: Record<string, string> = {
  standard: "#b8bcc2",
  atomic: "#c8b07a",
  torque: "#1f7a3a",
  rev: "#6fb4e6",
  light: "#f1f3f6",
  speed: "#e46a1c",
  power: "#2a2c30",
  hyper: "#b3121e",
  sprint: "#7a2bd1",
  mach: "#101114",
};
const GEAR_COLOR: Record<string, string> = {
  "gear-4.0": "#f2c200",
  "gear-4.0-pro": "#f2c200",
  "gear-4.2": "#7ad13a",
  "gear-5.0": "#8d929a",
  "gear-3.7": "#2f6bff",
  "gear-3.7-pro": "#2f6bff",
  "gear-3.5": "#e0262e",
  "gear-3.5-pro": "#e0262e",
  "gear-3.7-precision": "#1a1b1f",
  "gear-3.5-pro-precision": "#1a1b1f",
};
const BATTERY_COLOR: Record<string, string> = {
  "battery-nimh-2aa": "#1d2f7a",
  "battery-nimh-light": "#eef0f2",
  "battery-nimh-2500": "#111215",
  "battery-nimh-power": "#c3141c",
};
const BRAKE_COLOR: Record<string, string> = { "brake-soft": "#7cc7ff", "brake-mid": "#d42a2a", "brake-hard": "#1b1b1d", "brake-carbon-stay": "#55585e" };

function recolor(root: THREE.Object3D, color: string, opts: { metal?: number; rough?: number; filter?: (m: THREE.MeshStandardMaterial) => boolean } = {}) {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const next = mats.map((m) => {
      const sm = m as THREE.MeshStandardMaterial;
      if (!sm.isMeshStandardMaterial || (opts.filter && !opts.filter(sm))) return m;
      const c = sm.clone();
      c.color.set(color);
      c.map = null; // a texture would tint the new colour
      if (opts.metal !== undefined) c.metalness = opts.metal;
      if (opts.rough !== undefined) c.roughness = opts.rough;
      c.needsUpdate = true;
      return c;
    });
    mesh.material = Array.isArray(mesh.material) ? next : next[0];
  });
}

const std = (color: string, metal: number, rough: number, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) =>
  new THREE.MeshStandardMaterial({ color, metalness: metal, roughness: rough, ...extra });

/** Blender (x fwd, y left, z up) metres → three (x, y up, z) */
const pos = (x: number, y: number, z: number) => new THREE.Vector3(x, z, -y);

export interface PartVisualResult {
  /** Raise the machine by this much so the (resized) tyres touch the ground [m] */
  rideHeight: number;
}

/** Looks for parts without a hand-picked one (e.g. the Tamiya-based line-up), from their data and name. */
function derivedTireLook(p: ReturnType<typeof getPart>) {
  if (!p || p.category !== "tire") return null;
  const carbon = p.name.includes("カーボン");
  const wheel = carbon ? "#1a1c20" : p.name.includes("メッキ") ? "#d9dde3" : p.name.includes("ホワイト") ? "#f0f0ec" : "#c4c8cf";
  if (p.bounce >= 0.2) return { tire: p.name.includes("ブルー") ? "#2c55c9" : "#2f3237", wheel, rough: 1 };
  if (p.rollingResistance <= 0.021) return { tire: p.name.includes("グレー") ? "#8a9098" : "#5c6066", wheel, rough: 0.55 };
  if (p.name.includes("ホワイト")) return { tire: "#ecece6", wheel, rough: 0.8 };
  return { tire: "#121315", wheel, rough: 0.85 };
}

function derivedRollerLook(name: string) {
  if (name.includes("アルミ")) return { color: name.includes("HG") ? "#c9ced6" : "#d5d9de", metal: 0.8, rough: 0.3 };
  if (name.includes("ブルー") || name.includes("青")) return { color: "#2f6bff", metal: 0.1, rough: 0.45 };
  if (name.includes("ブラック") || name.includes("13-13")) return { color: "#1b1d22", metal: 0.1, rough: 0.45 };
  return { color: "#f2f2ee", metal: 0, rough: 0.55 };
}

export function applyPartVisuals(scene: THREE.Object3D, equipped: Partial<Equipped>, paint?: string): PartVisualResult {
  // the player's paint colour on the main body paint
  if (paint) {
    scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const next = mats.map((m) => {
        if (m.name !== "paint_main") return m;
        const c = (m as THREE.MeshStandardMaterial).clone();
        c.color.set(paint);
        return c;
      });
      mesh.material = Array.isArray(mesh.material) ? next : next[0];
    });
  }
  const root = scene.getObjectByName("Machine_001") ?? scene.children[0] ?? scene;
  // clear (polycarbonate) body: the shell turns see-through so the chassis, motor and batteries show
  const body = getPart(equipped.body ?? "");
  // body taken off: hide the shell and everything moulded on it (the wing is part of the shell)
  if (body && body.category === "body" && body.look === "none") {
    for (const name of ["Body", "Aero_Parts", "Rear_Wing"]) {
      const o = scene.getObjectByName(name);
      if (o) o.visible = false;
    }
  }
  if (body && body.category === "body" && body.look !== "solid") {
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      let a: THREE.Object3D | null = o;
      let isBody = false;
      while (a && a !== root) {
        if (/^Body/.test(a.name)) isBody = true;
        a = a.parent;
      }
      if (!isBody) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const next = mats.map((m) => {
        const c = (m as THREE.MeshStandardMaterial).clone();
        c.transparent = true;
        c.depthWrite = false;
        c.side = THREE.DoubleSide;
        c.metalness = 0;
        c.roughness = 0.08;
        c.map = null;
        if (body.look === "smoke") {
          c.color.set("#16191e");
          c.opacity = 0.5;
        } else {
          // keep a faint tint of the paint
          c.color.lerp(new THREE.Color("#ffffff"), 0.6);
          c.opacity = 0.22;
        }
        c.needsUpdate = true;
        return c;
      });
      mesh.material = Array.isArray(mesh.material) ? next : next[0];
      mesh.renderOrder = 3;
    });
  }
  const tire = getPart(equipped.tire ?? "");
  const roller = equipped.roller ?? "roller-plastic";
  const plate = getPart(equipped.plate ?? "");
  const spanBonus = plate && plate.category === "plate" ? plate.spanBonus : 0;

  // tyres + wheels: diameter and compound colours
  const d = tire && tire.category === "tire" ? tire.diameterMm : BASE_TIRE_MM;
  const k = d / BASE_TIRE_MM;
  const look = TIRE_LOOK[equipped.tire ?? ""] ?? derivedTireLook(tire) ?? TIRE_LOOK["tire-standard"];
  for (const c of ["FL", "FR", "RL", "RR"]) {
    for (const n of [`Tire_${c}`, `Wheel_${c}`]) {
      const o = scene.getObjectByName(n);
      if (!o) continue;
      // scale in the wheel plane (x, y); keep the width (three z = Blender y)
      o.scale.set(o.scale.x * k, o.scale.y * k, o.scale.z);
    }
    const t = scene.getObjectByName(`Tire_${c}`);
    const w = scene.getObjectByName(`Wheel_${c}`);
    if (t) recolor(t, look.tire, { metal: 0, rough: look.rough });
    if (w) recolor(w, look.wheel, { metal: 0.6, rough: 0.35 });
  }

  // rollers: size, finish, and how far out the plate puts them
  const rp = getPart(roller);
  const rs = ROLLER_SCALE[roller] ?? (rp && rp.category === "roller" ? (rp.span >= 0.103 ? 1.12 : rp.span >= 0.1 ? 1 : rp.span >= 0.095 ? 0.85 : 0.72) : 1);
  const rl = ROLLER_LOOK[roller] ?? (rp ? derivedRollerLook(rp.name) : null) ?? ROLLER_LOOK["roller-plastic"];
  for (const c of ["FL", "FR", "RL", "RR"]) {
    const o = scene.getObjectByName(`Roller_${c}`);
    if (!o) continue;
    o.scale.multiplyScalar(rs);
    const side = c.endsWith("L") ? 1 : -1; // L = Blender +y = three -z
    o.position.z -= side * (spanBonus / 2 + (rs - 1) * 0.004);
    recolor(o, rl.color, { metal: rl.metal, rough: rl.rough, filter: (m) => m.name !== "steel" });
  }

  // motor can colour (metal parts only: end bell and terminals keep theirs)
  const mId = (equipped.motor ?? "motor-standard").replace(/^motor-/, "").replace(/-pro$/, "");
  const motor = scene.getObjectByName("Motor");
  if (motor) recolor(motor, MOTOR_COLOR[mId] ?? MOTOR_COLOR.standard, { metal: 0.85, rough: 0.3, filter: (m) => m.metalness > 0.4 });

  const gear = scene.getObjectByName("Gearbox");
  const gc = GEAR_COLOR[equipped.gear ?? ""];
  if (gear && gc) recolor(gear, gc, { metal: equipped.gear?.includes("precision") ? 0.3 : 0, rough: 0.45, filter: (m) => m.metalness < 0.5 });
  // smoked see-through gear cover so the turning gears show (the gears are separate children named Gear_*)
  const box = scene.getObjectByName("Gearbox");
  box?.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (let a: THREE.Object3D | null = o; a && a !== box; a = a.parent) if (a.name.startsWith("Gear_")) return;
    const mats = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).map((m) => {
      const c = (m as THREE.MeshStandardMaterial).clone();
      if (c.metalness < 0.9) {
        c.transparent = true;
        c.opacity = 0.32;
        c.depthWrite = false;
      }
      return c;
    });
    mesh.material = Array.isArray(mesh.material) ? mats : mats[0];
  });

  const bc = BATTERY_COLOR[equipped.battery ?? ""];
  for (const n of ["Battery_Left", "Battery_Right"]) {
    const b = scene.getObjectByName(n);
    if (b && bc) recolor(b, bc, { metal: 0.3, rough: 0.4, filter: (m) => m.metalness < 0.8 });
  }

  // added parts: plates (front + rear), brake sponge, mass dampers
  const added = new THREE.Group();
  added.name = "EquippedParts";
  if (plate && plate.category === "plate" && plate.id !== "plate-none") {
    const carbon = plate.id.includes("carbon");
    const mat = std(carbon ? "#18191c" : "#c9ccd1", carbon ? 0.3 : 0, carbon ? 0.35 : 0.5, carbon ? {} : { transparent: true, opacity: 0.85 });
    const width = 0.084 + spanBonus * 2;
    for (const x of [0.066, -0.068]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.0015, width), mat);
      m.position.copy(pos(x, 0, 0.0095));
      added.add(m);
    }
  }
  const brake = equipped.brake && equipped.brake !== "brake-none" ? BRAKE_COLOR[equipped.brake] : null;
  if (brake) {
    const stay = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.0012, 0.05), std("#202226", 0.4, 0.4));
    stay.position.copy(pos(-0.082, 0, 0.004));
    const sponge = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.0025, 0.046), std(brake, 0, 0.95));
    sponge.position.copy(pos(-0.083, 0, 0.0022));
    added.add(stay, sponge);
  }
  const damper = getPart(equipped.damper ?? "");
  if (damper && damper.category === "damper" && damper.id !== "damper-none") {
    if (damper.id.startsWith("damper-slide")) {
      // sliding damper: a plate unit at the bumper that shifts sideways (animated in motion.ts)
      const x = damper.id.endsWith("front") ? 0.07 : -0.072;
      for (const [y, tag] of [[0.03, "L"], [-0.03, "R"]] as const) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.004, 0.014), std("#2a2e36", 0.6, 0.35));
        m.name = `SlideDamper_${tag}`;
        m.position.copy(pos(x, y, 0.012));
        added.add(m);
      }
    } else if (damperKind(damper.id) !== "fixed") {
      // the same units the physics simulates (game/parts/dampers.ts): front + rear pair, or one at the sides
      const units = massDampersOf(damper);
      const heavy = damper.massKg >= 0.01;
      const side = damperKind(damper.id) === "side";
      const ball = damperKind(damper.id) === "ball";
      const brass = !heavy && !ball;
      const r = heavy ? 0.0058 : 0.0046;
      const h = heavy ? 0.008 : damper.id.includes("slim") ? 0.003 : 0.0055;
      const mat = std(brass ? "#c9a227" : "#9aa0a8", 1, 0.25);
      const boltMat = std("#c8ccd2", 1, 0.3);
      units.forEach((u, i) => {
        for (const [y, tag] of [[side ? 0.034 : 0.026, "L"], [side ? -0.034 : -0.026, "R"]] as const) {
          const base = 0.012;
          const geo = ball ? new THREE.BoxGeometry(r * 2, h, r * 1.6) : new THREE.CylinderGeometry(r, r, h, 24);
          const m = new THREE.Mesh(geo, mat);
          // the weight rides loose on its bolt; motion.ts moves it with the simulated offset
          m.name = `MassDamper_${i}_${tag}`;
          m.position.copy(pos(u.x, y, base + h / 2));
          // bolt long enough for the play, with a stop washer on top
          const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.0007, 0.0007, h + u.travel + 0.004, 8), boltMat);
          bolt.position.copy(pos(u.x, y, base + (h + u.travel) / 2));
          const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.0019, 0.0019, 0.0006, 12), boltMat);
          cap.position.copy(pos(u.x, y, base + h + u.travel + 0.0003));
          added.add(bolt, cap, m);
        }
      });
    }
  }
  root.add(added);

  return { rideHeight: ((d - BASE_TIRE_MM) / 2) / 1000 };
}
