"use client";

/**
 * Test runs (benchMachine, tens of ms each) computed after the text is on screen, in a Web Worker so
 * the page never stutters (falls back to small main-thread slices if workers are unavailable).
 * Results are cached by machine spec + course, so coming back to a tab is instant.
 */
import { useEffect, useMemo, useState } from "react";
import { benchMachine, type BenchResult } from "@/game/parts/build";
import type { MachineSpec } from "@/game/machines/types";
import type { Course } from "@/game/circuits/course";

const cache = new Map<string, BenchResult>();
const MAX = 600;

export interface BenchJob {
  id: string;
  machine: MachineSpec;
  course: Course;
}

// one shared worker; results land in the cache and wake every hook that is waiting
let worker: Worker | null | undefined;
const inflight = new Set<string>();
const listeners = new Set<() => void>();
function getWorker(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    worker = new Worker(new URL("./bench.worker.ts", import.meta.url));
    worker.onmessage = (e: MessageEvent<{ key: string; result?: BenchResult; dropped?: string[] }>) => {
      if (e.data.dropped) {
        e.data.dropped.forEach((k) => inflight.delete(k));
        return;
      }
      inflight.delete(e.data.key);
      if (e.data.result) {
        cache.set(e.data.key, e.data.result);
        if (cache.size > MAX) cache.delete(cache.keys().next().value!);
      }
      listeners.forEach((f) => f());
    };
    worker.onerror = () => {
      worker = null;
      inflight.clear();
      listeners.forEach((f) => f());
    };
  } catch {
    worker = null;
  }
  return worker;
}

const keyOf = (j: BenchJob) => `${j.course.id}|${JSON.stringify(j.course.segments)}|${JSON.stringify(j.machine)}`;

/** Returns the results finished so far (by job id) and whether work remains. */
export function useBenches(jobs: BenchJob[]): { results: Record<string, BenchResult>; pending: boolean } {
  const keyed = useMemo(() => jobs.map((j) => ({ ...j, key: keyOf(j) })), [jobs]);
  const [, setTick] = useState(0);
  useEffect(() => {
    const wake = () => setTick((n) => n + 1);
    listeners.add(wake);
    return () => {
      listeners.delete(wake);
    };
  }, []);
  useEffect(() => {
    let cancelled = false;
    let timer = 0;
    const todo = keyed.filter((j) => !cache.has(j.key));
    if (!todo.length) return;
    const w = getWorker();
    if (w) {
      // the newest request replaces whatever is still waiting in the worker
      todo.forEach((j) => inflight.add(j.key));
      w.postMessage({ jobs: todo.map((j) => ({ key: j.key, machine: j.machine, course: j.course })) });
      return;
    }
    const work = () => {
      if (cancelled) return;
      const t0 = performance.now();
      // ~12 ms slices keep scrolling and taps responsive
      while (todo.length && performance.now() - t0 < 12) {
        const j = todo.shift()!;
        if (!cache.has(j.key)) {
          cache.set(j.key, benchMachine(j.machine, j.course));
          if (cache.size > MAX) cache.delete(cache.keys().next().value!);
        }
      }
      setTick((n) => n + 1);
      if (todo.length) timer = window.setTimeout(work, 0);
    };
    // let the text render first
    timer = window.setTimeout(work, 30);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [keyed]);
  const results: Record<string, BenchResult> = {};
  let pending = false;
  for (const j of keyed) {
    const r = cache.get(j.key);
    if (r) results[j.id] = r;
    else pending = true;
  }
  return { results, pending };
}
