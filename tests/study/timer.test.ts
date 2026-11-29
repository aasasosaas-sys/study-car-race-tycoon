import { describe, expect, it } from "vitest";
import { buildIntervals, formatDuration, snapshot, validateEvents, TimerEventError, type StudySessionLog } from "@/game/study/timer";

const MIN = 60_000;
const T0 = 1_700_000_000_000;

function free(events: [string, number][]): StudySessionLog {
  return { id: "s", mode: "free", events: events.map(([type, m]) => ({ type: type as never, at: T0 + m * MIN })) };
}
function pomo(events: [string, number][], cfg = { studyMinutes: 25, breakMinutes: 5, autoBreak: true, autoResume: false }): StudySessionLog {
  return { ...free(events), mode: "pomodoro", pomodoro: cfg };
}

describe("validateEvents", () => {
  it("accepts a normal sequence", () => {
    expect(() => validateEvents(free([["start", 0], ["pause", 10], ["resume", 15], ["end", 30]]).events, T0 + 30 * MIN)).not.toThrow();
  });
  it.each([
    ["no start", [["pause", 0]]],
    ["double start", [["start", 0], ["start", 1]]],
    ["pause while paused", [["start", 0], ["pause", 1], ["pause", 2]]],
    ["resume while running", [["start", 0], ["resume", 1]]],
    ["event after end", [["start", 0], ["end", 1], ["pause", 2]]],
    ["time going backwards", [["start", 5], ["pause", 1]]],
  ])("rejects %s", (_, ev) => {
    expect(() => validateEvents(free(ev as [string, number][]).events, T0 + 60 * MIN)).toThrow(TimerEventError);
  });
  it("allows resume without pause only in pomodoro (leaving an auto break)", () => {
    const ev = free([["start", 0], ["resume", 27]]).events;
    expect(() => validateEvents(ev, T0 + 30 * MIN, "pomodoro")).not.toThrow();
    expect(() => validateEvents(ev, T0 + 30 * MIN, "free")).toThrow(TimerEventError);
  });
  it("rejects events from the future", () => {
    expect(() => validateEvents(free([["start", 0], ["pause", 10]]).events, T0)).toThrow(TimerEventError);
  });
});

describe("free timer", () => {
  it("splits study and manual break", () => {
    const s = snapshot(free([["start", 0], ["pause", 20], ["resume", 30], ["end", 50]]), T0 + 99 * MIN);
    expect(s.status).toBe("ended");
    expect(s.studyMs).toBe(40 * MIN);
    expect(s.breakMs).toBe(10 * MIN);
  });
  it("counts running time up to now (background-safe)", () => {
    const s = snapshot(free([["start", 0]]), T0 + 12 * MIN);
    expect(s.status).toBe("study");
    expect(s.studyMs).toBe(12 * MIN);
    expect(s.phaseRemainingMs).toBeNull();
  });
  it("is idle without a log", () => {
    expect(snapshot(null, T0).status).toBe("idle");
  });
});

describe("pomodoro", () => {
  it("auto-switches to break after the study phase and waits for manual resume", () => {
    const log = pomo([["start", 0]]);
    const at27 = snapshot(log, T0 + 27 * MIN);
    expect(at27.status).toBe("break");
    expect(at27.autoBreak).toBe(true);
    expect(at27.studyMs).toBe(25 * MIN);
    expect(at27.phaseRemainingMs).toBe(3 * MIN);
    // break over, waiting for resume: still counted as break, no more study
    const at40 = snapshot(log, T0 + 40 * MIN);
    expect(at40.studyMs).toBe(25 * MIN);
    expect(at40.breakMs).toBe(15 * MIN);
    expect(at40.phaseRemainingMs).toBe(0);
  });
  it("auto-resume runs study/break cycles deterministically", () => {
    const log = pomo([["start", 0]], { studyMinutes: 25, breakMinutes: 5, autoBreak: true, autoResume: true });
    const s = snapshot(log, T0 + 65 * MIN); // 25 study, 5 break, 25 study, 5 break, 5 study
    expect(s.studyMs).toBe(55 * MIN);
    expect(s.breakMs).toBe(10 * MIN);
    expect(s.status).toBe("study");
    expect(s.phaseRemainingMs).toBe(20 * MIN);
  });
  it("manual pause carries the study progress of the phase over", () => {
    const log = pomo([["start", 0], ["pause", 10], ["resume", 20]]);
    const s = snapshot(log, T0 + 30 * MIN);
    expect(s.studyMs).toBe(20 * MIN);
    expect(s.phaseRemainingMs).toBe(5 * MIN);
  });
  it("resume during an auto break starts a fresh study phase", () => {
    const log = pomo([["start", 0], ["resume", 27]]);
    const s = snapshot(log, T0 + 30 * MIN);
    expect(s.studyMs).toBe(28 * MIN);
    expect(s.phaseRemainingMs).toBe(22 * MIN);
  });
  it("produces contiguous, non-overlapping intervals", () => {
    const iv = buildIntervals(pomo([["start", 0], ["pause", 40], ["resume", 50], ["end", 90]]), T0 + 90 * MIN);
    for (let i = 1; i < iv.length; i++) {
      expect(iv[i].start).toBe(iv[i - 1].end);
      expect(iv[i].kind).not.toBe(iv[i - 1].kind);
    }
    expect(iv[0].start).toBe(T0);
    expect(iv[iv.length - 1].end).toBe(T0 + 90 * MIN);
  });
});

describe("formatDuration", () => {
  it("formats h:m:s and m:s", () => {
    expect(formatDuration(3_723_000)).toBe("01:02:03");
    expect(formatDuration(65_000, false)).toBe("01:05");
    expect(formatDuration(-5)).toBe("00:00:00");
  });
});
