/**
 * Machine / part specifications used by the simulation. SI units unless noted.
 * Pure data: no React / three.js dependency.
 */

export interface MotorSpec {
  id: string;
  name: string;
  /** No-load speed at the rated voltage [rpm] */
  noLoadRpm: number;
  ratedVoltage: number;
  /** Winding resistance at 25 °C [ohm] */
  resistance: number;
  /** Friction torque loss [N·m] */
  frictionTorque: number;
  /** Thermal capacity [J/K] and cooling coefficient [W/K] */
  heatCapacity: number;
  cooling: number;
  massKg: number;
}

export interface BatterySpec {
  id: string;
  name: string;
  cells: number;
  capacityMah: number;
  /** Internal resistance per cell at 25 °C, new [ohm] */
  cellResistance: number;
  /** Open-circuit voltage per cell vs state of charge: [soc, volts] ascending by soc */
  ocvCurve: [number, number][];
  /** Below this pack voltage under load the machine cannot run (cutoff) */
  cutoffVoltage: number;
  massKg: number;
}

export interface MachineSpec {
  id: string;
  name: string;
  /** Total mass including body, chassis and parts but excluding motor and batteries [kg] */
  baseMassKg: number;
  /** Centre of gravity height [m] */
  cgHeight: number;
  /** Lateral span between guide rollers [m] (wall-guided cornering) */
  rollerSpan: number;
  tireRadius: number;
  /** Motor revolutions per wheel revolution */
  gearRatio: number;
  /** Drivetrain efficiency 0..1 */
  drivetrainEfficiency: number;
  rollingResistance: number;
  /** Drag coefficient × frontal area [m²] */
  dragArea: number;
  /** Bearing loss force per m/s [N·s/m] */
  bearingLoss: number;
  /** Friction coefficient of the guide rollers against the wall */
  rollerFriction: number;
  motor: MotorSpec;
  battery: BatterySpec;
  /** Brake strength 0..1 (brake sponges rubbing on slopes, humps and ramps) */
  brake?: number;
  /** Landing/bounce absorption 0..1 (mass dampers, soft tyres) */
  damper?: number;
  /** Scrape multiplier from a lowered body (1 = stock; higher scrapes more on banks and steep climbs) */
  rideLow?: number;
  /** Body shell strength after machining (1 = intact); a weak shell cracks on hard landings */
  bodyStrength?: number;
}

export interface BatteryState {
  /** State of charge 0..1 */
  soc: number;
  /** Ageing 0 (new) .. 1 (dead): raises internal resistance, not recovered by charging */
  wear: number;
}

export function totalMass(m: MachineSpec): number {
  return m.baseMassKg + m.motor.massKg + m.battery.massKg;
}
