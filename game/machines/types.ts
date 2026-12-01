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
  /** Landing/bounce absorption 0..1 (soft tyres, research); mass dampers are modelled as moving masses below */
  damper?: number;
  /** Mass dampers: weights that ride loose on a bolt and slam into their stops (simulated, game/simulation/body.ts) */
  massDampers?: MassDamperSpec[];
  /** Sliding damper 0..1: the roller stay gives sideways, which damps the roll on the wall */
  slideDamper?: number;
  /** Tyre compound (game/parts/traits.ts): grip μ, bounce frequency [Hz] and damping ratio */
  tyreGrip?: number;
  tyreHz?: number;
  tyreZeta?: number;
  /** Wall contact height of the rollers [m] */
  rollerHeight?: number;
  /** Extra roll before riding over the wall (two-stage rollers, stabilisers) [rad] */
  rollCatch?: number;
  /** Extra roll damping from the rollers (rubber / plastic rings) */
  rollDamping?: number;
  /** Roller down-thrust angle [rad] */
  rollerThrust?: number;
  /** How far the roller stays bend in at 3 g of wall load [m] */
  stayFlex?: number;
  /** Scrape multiplier from a lowered body (1 = stock; higher scrapes more on banks and steep climbs) */
  rideLow?: number;
  /** Body shell strength after machining (1 = intact); a weak shell cracks on hard landings */
  bodyStrength?: number;
}

/** One mass damper unit (a pair L/R counts as one unit with both weights). */
export interface MassDamperSpec {
  /** mount position along the machine [m] (+ front, from the centre) */
  x: number;
  /** the moving weight [kg] */
  massKg: number;
  /** free play of the weight on its bolt [m] */
  travel: number;
  /** bounce of the weight off its stops (0 = dead, 1 = elastic) */
  restitution: number;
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
