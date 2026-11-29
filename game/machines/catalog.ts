import type { BatterySpec, MachineSpec, MotorSpec } from "./types";

/** Starter motor: modest speed, efficient. Values are toy-scale DC motor estimates (tuning data, not measured). */
export const MOTOR_STANDARD: MotorSpec = {
  id: "motor-standard",
  name: "スタンダードモーター",
  noLoadRpm: 15000,
  ratedVoltage: 3.0,
  resistance: 1.2,
  // no-load current ≈ 0.4 A (brush + bearing friction), typical for toy DC motors
  frictionTorque: 0.00075,
  heatCapacity: 9,
  cooling: 0.16,
  massKg: 0.017,
};

export const MOTOR_SPEED: MotorSpec = {
  id: "motor-speed",
  name: "スピードモーター",
  noLoadRpm: 21000,
  ratedVoltage: 3.0,
  resistance: 0.85,
  frictionTorque: 0.0007,
  heatCapacity: 9,
  cooling: 0.16,
  massKg: 0.018,
};

/** Two AA NiMH cells (rechargeable, charged in the pit). */
export const BATTERY_NIMH_2AA: BatterySpec = {
  id: "battery-nimh-2aa",
  name: "単3ニッケル水素 ×2",
  cells: 2,
  capacityMah: 1900,
  cellResistance: 0.035,
  ocvCurve: [
    [0.0, 0.95],
    [0.05, 1.12],
    [0.15, 1.19],
    [0.5, 1.24],
    [0.85, 1.29],
    [0.95, 1.34],
    [1.0, 1.42],
  ],
  cutoffVoltage: 1.8,
  massKg: 0.052,
};

export const MACHINE_001: MachineSpec = {
  id: "machine-001",
  name: "Machine 001",
  baseMassKg: 0.065,
  cgHeight: 0.0175,
  rollerSpan: 0.097,
  tireRadius: 0.013,
  gearRatio: 4.0,
  drivetrainEfficiency: 0.7,
  rollingResistance: 0.03,
  dragArea: 0.0016,
  bearingLoss: 0.012,
  rollerFriction: 0.06,
  motor: MOTOR_STANDARD,
  battery: BATTERY_NIMH_2AA,
};
