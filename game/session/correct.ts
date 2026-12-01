/**
 * Correcting study time (the timer was left running): it can only be made SHORTER, never longer.
 *  - before the session is confirmed: `trimLog` cuts the log where the real study time ends, so the race,
 *    the laps and every reward are computed from the corrected time exactly as if the player had pressed "end" then;
 *  - after: `correctRecord` shortens a past record and takes back what the extra time earned, in proportion
 *    (study coins, lap prize, research points), lowers the lifetime / today's study time, and takes back
 *    daily rewards (boxes / medal) that the corrected day no longer reaches, if they are still unused.
 *    Coins and research points may go below zero if they were already spent.
 */
import { DAILY_MILESTONES, LIFETIME_MILESTONES } from "../config/economy";
import { dayKey } from "../economy/rewards";
import type { Profile, SessionRecord } from "../player/profile";
import { buildIntervals, type StudySessionLog } from "../study/timer";

/** study time of a (running) log up to `now` */
export function logStudyMs(log: StudySessionLog, now: number): number {
  return buildIntervals(log, now).reduce((s, iv) => s + (iv.kind === "study" ? iv.end - iv.start : 0), 0);
}

/** The log ended at the moment its study time reached `targetStudyMs` (the log itself if it never did). */
export function trimLog(log: StudySessionLog, targetStudyMs: number, now: number): StudySessionLog {
  const target = Math.max(1000, targetStudyMs);
  let acc = 0;
  let cut: number | null = null;
  for (const iv of buildIntervals(log, now)) {
    if (iv.kind !== "study") continue;
    const len = iv.end - iv.start;
    if (acc + len >= target) {
      cut = iv.start + (target - acc);
      break;
    }
    acc += len;
  }
  if (cut === null) return log;
  const at = Math.round(cut);
  const events = log.events.filter((e, i) => i === 0 || (e.at < at && e.type !== "end"));
  return { ...log, events: [...events, { type: "end", at }] };
}

export interface CorrectionResult {
  ok: true;
  profile: Profile;
  coinsBack: number;
  researchBack: number;
  /** daily rewards taken back */
  revoked: string[];
  /** daily rewards the corrected time no longer reaches but that were already used (kept) */
  alreadyUsed: string[];
}

export function correctRecord(profile: Profile, recordId: string, newStudyMs: number, tzOffsetMinutes?: number): CorrectionResult | { ok: false; error: string } {
  const rec = profile.history.find((h) => h.id === recordId);
  if (!rec) return { ok: false, error: "記録が見つかりません" };
  const next = Math.max(0, Math.round(newStudyMs));
  if (next >= rec.studyMs) return { ok: false, error: "勉強時間は短くすることだけできます" };
  const diff = rec.studyMs - next;
  const r = rec.studyMs > 0 ? next / rec.studyMs : 0;
  const keep = (n: number) => Math.floor(n * r + 1e-9);

  const studyCoins = rec.studyCoins ?? rec.coins - (rec.prizeCoins ?? 0);
  const prizeCoins = rec.prizeCoins ?? 0;
  const newStudyCoins = keep(studyCoins);
  const newPrize = keep(prizeCoins);
  const newResearch = keep(rec.researchTenths);
  const coinsBack = studyCoins - newStudyCoins + (prizeCoins - newPrize);
  const researchBack = rec.researchTenths - newResearch;

  // that day's total study after the correction (from the records kept on this device)
  const key = dayKey(rec.endedAt, tzOffsetMinutes);
  const dayTotal = profile.history.reduce((s, h) => s + (dayKey(h.endedAt, tzOffsetMinutes) === key ? (h.id === rec.id ? next : h.studyMs) : 0), 0);
  const inventory = { ...profile.inventory };
  const wallet = { ...profile.wallet, coins: profile.wallet.coins - coinsBack, researchTenths: profile.wallet.researchTenths - researchBack };
  const revoked: string[] = [];
  const alreadyUsed: string[] = [];
  const lost = new Set<string>();
  for (const id of rec.unlocked) {
    const m = DAILY_MILESTONES.find((x) => x.id === id);
    if (!m || dayTotal >= m.minutes * 60_000) continue;
    lost.add(id);
    if (m.reward.kind === "medal") {
      if (wallet.medals >= m.reward.amount) {
        wallet.medals -= m.reward.amount;
        revoked.push(m.reward.label);
      } else alreadyUsed.push(m.reward.label);
    } else if ((inventory[m.reward.item] ?? 0) > 0) {
      inventory[m.reward.item] -= 1;
      if (inventory[m.reward.item] === 0) delete inventory[m.reward.item];
      revoked.push(m.reward.label);
    } else alreadyUsed.push(m.reward.label);
  }

  const lifetimeStudyMs = Math.max(0, profile.lifetimeStudyMs - diff);
  const lifetimeClaimed = profile.lifetimeClaimed.filter((id) => {
    const m = LIFETIME_MILESTONES.find((x) => x.id === id);
    return !m || lifetimeStudyMs >= m.hours * 3_600_000;
  });
  const day =
    profile.day.key === key
      ? { ...profile.day, studyMs: Math.max(0, profile.day.studyMs - diff), claimed: profile.day.claimed.filter((id) => !lost.has(id)) }
      : profile.day;

  const corrected: SessionRecord = {
    ...rec,
    studyMs: next,
    laps: keep(rec.laps),
    distanceM: rec.distanceM * r,
    prizeLaps: rec.prizeLaps !== undefined ? keep(rec.prizeLaps) : undefined,
    studyCoins: newStudyCoins,
    prizeCoins: newPrize,
    coins: newStudyCoins + newPrize,
    researchTenths: newResearch,
    unlocked: rec.unlocked.filter((id) => !lost.has(id) && lifetimeClaimed.concat(DAILY_MILESTONES.map((m) => m.id)).includes(id)),
    correctedFromMs: rec.correctedFromMs ?? rec.studyMs,
  };
  return {
    ok: true,
    profile: { ...profile, wallet, inventory, lifetimeStudyMs, lifetimeClaimed, day, history: profile.history.map((h) => (h.id === rec.id ? corrected : h)) },
    coinsBack,
    researchBack,
    revoked,
    alreadyUsed,
  };
}
