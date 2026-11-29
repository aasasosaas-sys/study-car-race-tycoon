/**
 * Simulation constants. Bump SIM_VERSION whenever results for the same input would change,
 * so stored race results can be re-verified with the matching engine version.
 */
export const SIM_VERSION = 1;

/** Fixed time step [s] (deterministic, independent of rendering frame rate) */
export const SIM_DT = 0.02;

export const GRAVITY = 9.81;
export const AIR_DENSITY = 1.2;

/**
 * Wall-guided cornering factor (tuning): a_lim = g · K · (rollerSpan/2) / cgHeight.
 * Lower CG or wider roller span → faster corners.
 */
export const CORNER_GRIP_FACTOR = 2.2;

/** Time lost when the machine flies off the course and is put back by a marshal [s] */
export const COURSE_OUT_PENALTY_S = 3;

/** Charge current of the basic charger used during breaks [A] */
export const BASIC_CHARGER_AMPS = 1.0;
/** Charge current of the purchasable automatic pit charger (works during study time) [A] */
export const AUTO_PIT_CHARGER_AMPS = 3.8; // ~2C fast charge: empty -> 80 % in ~25 min
/** Leave the pit when the battery reaches this state of charge */
export const PIT_EXIT_SOC = 0.8;

/** Telemetry sample interval [s] */
export const SAMPLE_INTERVAL_S = 1;
