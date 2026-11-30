/**
 * Electrical / mechanical powertrain model (pure functions).
 *
 * Motor: linear DC model with Kt = Ke = Vrated / ω0.
 *   I = (Voc − Ke·ω) / (Rmotor(T) + Rbattery)
 *   τ = Kt(T)·I − τfriction
 * Battery: OCV(soc) per cell × cells, internal resistance grows with wear.
 * Heat: copper loss I²R heats the motor, Newtonian cooling to ambient.
 */
import type { BatterySpec, BatteryState, MotorSpec } from "../machines/types";

export const AMBIENT_C = 25;

export function motorKt(m: MotorSpec): number {
  return m.ratedVoltage / ((m.noLoadRpm * 2 * Math.PI) / 60);
}

/** Winding resistance rises ~0.39 %/K (copper). */
export function motorResistance(m: MotorSpec, tempC: number): number {
  return m.resistance * (1 + 0.0039 * (tempC - AMBIENT_C));
}

/** Magnet weakens slightly when hot (~0.12 %/K). */
export function motorKtAt(m: MotorSpec, tempC: number): number {
  return motorKt(m) * Math.max(0.5, 1 - 0.0012 * (tempC - AMBIENT_C));
}

export function cellOcv(b: BatterySpec, soc: number): number {
  const c = b.ocvCurve;
  const s = Math.min(1, Math.max(0, soc));
  for (let i = 1; i < c.length; i++) {
    if (s <= c[i][0]) {
      const [s0, v0] = c[i - 1];
      const [s1, v1] = c[i];
      return v0 + ((v1 - v0) * (s - s0)) / (s1 - s0);
    }
  }
  return c[c.length - 1][1];
}

export function packOcv(b: BatterySpec, st: BatteryState): number {
  return cellOcv(b, st.soc) * b.cells;
}

export function packResistance(b: BatterySpec, st: BatteryState): number {
  return b.cellResistance * b.cells * (1 + 3 * st.wear);
}

export interface MotorOutput {
  current: number;
  torque: number;
  /** Battery terminal voltage under load */
  terminalVoltage: number;
  copperLossW: number;
}

/** Motor output at shaft speed ω [rad/s]. Current never reverses (no regen on a toy motor). */
export function motorOutput(m: MotorSpec, b: BatterySpec, bs: BatteryState, omega: number, tempC: number): MotorOutput {
  const voc = packOcv(b, bs);
  const rb = packResistance(b, bs);
  const rm = motorResistance(m, tempC);
  const kt = motorKtAt(m, tempC);
  const current = Math.max(0, (voc - kt * omega) / (rm + rb));
  const torque = Math.max(0, kt * current - m.frictionTorque);
  return { current, torque, terminalVoltage: voc - current * rb, copperLossW: current * current * rm };
}

/** Advance motor temperature by dt seconds. */
export function stepMotorTemp(m: MotorSpec, tempC: number, heatW: number, dt: number): number {
  const cool = m.cooling * (tempC - AMBIENT_C);
  return tempC + ((heatW - cool) / m.heatCapacity) * dt;
}

/** Drain (or charge with negative current) the battery. Returns new state. */
export function stepBattery(b: BatterySpec, st: BatteryState, currentA: number, dt: number): BatteryState {
  const capacityAs = (b.capacityMah / 1000) * 3600;
  const soc = Math.min(1, Math.max(0, st.soc - (currentA * dt) / capacityAs));
  // Wear: ~0.02 % per full-capacity equivalent discharged (charging does not repair it).
  // Charging faster than 1C heats NiMH cells and wears them too: +0.03 % per full charge for each C above 1.
  const cRate = Math.abs(currentA) / (b.capacityMah / 1000);
  const wear =
    currentA > 0
      ? Math.min(1, st.wear + ((currentA * dt) / capacityAs) * 0.0002)
      : Math.min(1, st.wear + ((-currentA * dt) / capacityAs) * 0.0003 * Math.max(0, cRate - 1));
  return { soc, wear };
}
