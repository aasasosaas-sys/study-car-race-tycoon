/**
 * Simulation constants. Bump SIM_VERSION whenever results for the same input would change,
 * so stored race results can be re-verified with the matching engine version.
 */
export const SIM_VERSION = 7; // 7: course-out recovery 1 s (was 3 s); 6: upgradeable pit chargers (spare packs, relay machines, fast-charge wear); 5: rigid-body physics on the unrolled profile (game/simulation/body.ts) // 2: banks, waves, washboards, jumps, lane-change bridges; 3: brakes, dampers, bearings, plates

/** Fixed time step [s] (deterministic, independent of rendering frame rate) */
export const SIM_DT = 0.02;

export const GRAVITY = 9.81;
export const AIR_DENSITY = 1.2;

/**
 * Wall-guided cornering factor (tuning): a_lim = g · K · (rollerSpan/2) / cgHeight.
 * Lower CG or wider roller span → faster corners.
 */
export const CORNER_GRIP_FACTOR = 1.8;

/** Banked corner: the wall-guided limit acceleration is multiplied by (1 + BANK_GAIN·sin(bank)) (tuning) */
export const BANK_GAIN = 2.0;
/** Wave/washboard: extra resistance = WAVE_DAMPING · m · v² · κ (energy lost bouncing over humps, tuning) */
export const WAVE_DAMPING = 0.06;
/** Washboard: extra resistance = WASHBOARD_DRAG · m · v² · (bump height / spacing), tuning */
export const WASHBOARD_DRAG = 1.0;
/** How far past "wheels just leave the track" a machine survives a hump (v²κ/g), tuning */
export const AIR_TOLERANCE = 2.4;
/** Waves/jumps: stability scales with sqrt(mass / this) */
export const STABILITY_REF_MASS_KG = 0.15;

/** Brake: deceleration at full strength while rubbing on slopes, humps and ramps [m/s²] (tuning) */
export const BRAKE_DECEL = 3.0;
/** Brake: jump/hump speed limit multiplier at full strength = 1 + this (tuning) */
export const BRAKE_JUMP_GAIN = 0.35;
/** Mass damper / soft tyres: stability multiplier at full absorption = 1 + this (tuning) */
export const DAMPER_GAIN = 0.6;

/** Banks from this angle on have a twisted approach that can rub low brakes (bank-through) */
export const BANK_SCRAPE_MIN = (15 * Math.PI) / 180;
/** Grade change [rad] above which low parts scrape at the foot of a climb (≈ 25°) */
export const SCRAPE_KINK = (25 * Math.PI) / 180;
/** Scrape level at which the machine gets stuck (strong brake + small tyres on a very steep climb) */
export const SCRAPE_STUCK = 0.7;

/** Time lost when the machine flies off the course and is put back by a marshal [s] */
export const COURSE_OUT_PENALTY_S = 1;

/** Charge current of the basic charger used during breaks [A] */
export const BASIC_CHARGER_AMPS = 1.0;
/** Charge current of the purchasable automatic pit charger (works during study time) [A] */
export const AUTO_PIT_CHARGER_AMPS = 3.8; // ~2C fast charge: empty -> 80 % in ~25 min
/** Leave the pit when the battery reaches this state of charge */
export const PIT_EXIT_SOC = 0.8;

/** Telemetry sample interval [s] */
export const SAMPLE_INTERVAL_S = 1;
