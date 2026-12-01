/**
 * Session confirmation: study log → authoritative race result → rewards → new profile.
 * Pure and idempotent (a session id is only rewarded once). The same function can run on
 * the server to verify a client's claim.
 */
import { DAILY_MILESTONES } from "../config/economy";
import { computeSessionReward, dayKey } from "../economy/rewards";
import { lapPrize } from "../economy/coursePrize";
import type { Course } from "../circuits/course";
import type { MachineSpec } from "../machines/types";
import type { Profile, SessionRecord } from "../player/profile";
import { pitSetup, sessionProfile, sessionStartProfile } from "../catalog";
import { teamBonus } from "../research/tree";
import { simulate, type SimResult } from "../simulation/run";
import { buildIntervals, validateEvents, type StudySessionLog } from "../study/timer";

export interface ConfirmOutcome {
  profile: Profile;
  record: SessionRecord | null;
  sim: SimResult | null;
  /** Labels of rewards unlocked by this session (for the result screen) */
  unlockedLabels: string[];
  alreadyConfirmed: boolean;
}

const HISTORY_LIMIT = 100;

export function confirmSession(params: {
  profile: Profile;
  log: StudySessionLog;
  now: number;
  /** the machine at the start of the session */
  machine: MachineSpec;
  /** parts swapped while it ran (game/catalog.ts sessionMachines) */
  changes?: { at: number; machine: MachineSpec }[];
  course: Course;
  tzOffsetMinutes?: number;
}): ConfirmOutcome {
  const { profile, now, machine, course } = params;
  if (profile.confirmedSessionIds.includes(params.log.id)) {
    return { profile, record: null, sim: null, unlockedLabels: [], alreadyConfirmed: true };
  }
  // close the log if the player did not press "end" (e.g. app closed)
  const last = params.log.events[params.log.events.length - 1];
  const log: StudySessionLog = last?.type === "end" ? params.log : { ...params.log, events: [...params.log.events, { type: "end", at: now }] };
  validateEvents(log.events, now, log.mode);

  const intervals = buildIntervals(log, now);
  const startedAt = log.events[0].at;
  const endedAt = log.events[log.events.length - 1].at;
  let studyMs = 0;
  let breakMs = 0;
  for (const iv of intervals) {
    if (iv.kind === "study") studyMs += iv.end - iv.start;
    else breakMs += iv.end - iv.start;
  }

  const key = dayKey(endedAt, params.tzOffsetMinutes);
  const day = profile.day.key === key ? profile.day : { key, studyMs: 0, claimed: [] };
  const reward = computeSessionReward({
    sessionStudyMs: studyMs,
    lifetimeBeforeMs: profile.lifetimeStudyMs,
    dayBeforeMs: day.studyMs,
    dailyClaimed: new Set(day.claimed),
    lifetimeClaimed: new Set(profile.lifetimeClaimed),
  });

  const sim = simulate({
    machine,
    changes: params.changes,
    course,
    intervals,
    ...pitSetup(sessionStartProfile(profile, log), machine, startedAt),
    recordSamples: false,
  });

  // every lap actually run while studying pays coins on top (more per lap on longer / harder courses);
  // team research (as of the session start) raises the lap prize and the research points
  const bonus = teamBonus(sessionProfile(profile, log).research);
  const prize = lapPrize(course, sim.laps, bonus.lapPrize);
  const researchTenths = Math.floor(reward.researchTenths * bonus.researchGain + 1e-9);
  const wallet = { ...profile.wallet, coins: profile.wallet.coins + reward.coins + prize.coins, researchTenths: profile.wallet.researchTenths + researchTenths };
  const inventory = { ...profile.inventory };
  const unlockedLabels: string[] = [];
  for (const id of reward.dailyUnlocked) {
    const m = DAILY_MILESTONES.find((x) => x.id === id);
    if (!m) continue;
    unlockedLabels.push(m.reward.label);
    if (m.reward.kind === "medal") wallet.medals += m.reward.amount;
    else inventory[m.reward.item] = (inventory[m.reward.item] ?? 0) + 1;
  }
  for (const id of reward.lifetimeUnlocked) unlockedLabels.push(id);

  const record: SessionRecord = {
    id: log.id,
    startedAt,
    endedAt,
    studyMs,
    breakMs,
    laps: sim.laps,
    bestLapS: sim.bestLapS,
    distanceM: sim.distanceM,
    courseOuts: sim.courseOuts,
    pitStops: sim.pitStops,
    coins: reward.coins + prize.coins,
    studyCoins: reward.coins,
    prizeCoins: prize.coins,
    prizeMultiplier: prize.multiplier,
    prizeLaps: prize.laps,
    coinsPerLap: prize.perLap,
    courseId: course.id,
    researchTenths,
    unlocked: [...reward.dailyUnlocked, ...reward.lifetimeUnlocked],
    simVersion: sim.simVersion,
  };

  const next: Profile = {
    ...profile,
    wallet,
    inventory,
    lifetimeStudyMs: profile.lifetimeStudyMs + studyMs,
    day: { key, studyMs: day.studyMs + studyMs, claimed: [...day.claimed, ...reward.dailyUnlocked] },
    lifetimeClaimed: [...profile.lifetimeClaimed, ...reward.lifetimeUnlocked],
    confirmedSessionIds: [...profile.confirmedSessionIds, log.id].slice(-500),
    battery: sim.battery,
    batteryUpdatedAt: endedAt,
    pit: { ...profile.pit, spares: sim.spares, relayBattery: sim.relayBattery ?? profile.pit.relayBattery },
    history: [record, ...profile.history].slice(0, HISTORY_LIMIT),
  };
  return { profile: next, record, sim, unlockedLabels, alreadyConfirmed: false };
}
