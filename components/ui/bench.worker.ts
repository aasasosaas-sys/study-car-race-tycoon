/// <reference lib="webworker" />
// Test runs off the main thread: the page stays smooth while the shop / course list fills in.
// Each message replaces the waiting queue (the tab the player opened last goes first); dropped
// jobs are reported back so they can be asked for again later.
import { benchMachine } from "@/game/parts/build";

type Job = { key: string; machine: Parameters<typeof benchMachine>[0]; course: Parameters<typeof benchMachine>[1] };
let queue: Job[] = [];
let running = false;
const post = (m: unknown) => (self as unknown as Worker).postMessage(m);

function run() {
  const j = queue.shift();
  if (!j) {
    running = false;
    return;
  }
  try {
    post({ key: j.key, result: benchMachine(j.machine, j.course) });
  } catch (err) {
    post({ key: j.key, error: String(err) });
  }
  setTimeout(run, 0); // lets the next message (a newer queue) in between jobs
}

self.onmessage = (e: MessageEvent<{ jobs: Job[] }>) => {
  const keep = new Set(e.data.jobs.map((j) => j.key));
  const dropped = queue.filter((j) => !keep.has(j.key)).map((j) => j.key);
  if (dropped.length) post({ dropped });
  queue = e.data.jobs;
  if (!running) {
    running = true;
    setTimeout(run, 0);
  }
};
