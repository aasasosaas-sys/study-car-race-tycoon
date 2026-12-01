/**
 * Cloud save: the game state (profile, the running study session, last result) is kept in Supabase per
 * account, so the same save continues on every device you sign in on. Accounts are an ID + password (no
 * email); everything goes through the circuit_* SQL functions (database/supabase/002_*.sql) with the session
 * token kept in localStorage.
 *
 * - The local IndexedDB save stays the working copy (the game still runs offline / signed out).
 * - Each upload carries a revision; an upload only succeeds against the revision this device last saw
 *   (optimistic lock), so two devices never silently overwrite each other.
 * - On sign-in, focus or a failed upload the remote save is compared with the local one:
 *   only the cloud changed → take it; only this device changed → upload; both changed → the cloud wins
 *   (while signed in the cloud save is the main one). The player is asked only once: the first time this
 *   device is linked to the account while it already has its own, different progress.
 * - The public player card (circuit_players: name, machine, total study time) is updated with each upload,
 *   for friends / online features later.
 */
import { create } from "zustand";
import { supabase } from "@/lib/supabase";
import { useGame } from "@/stores/gameStore";
import { migrateProfile, type Profile } from "@/game/player/profile";
import { STARTING_BALANCE } from "@/game/config/economy";
import { snapshot } from "@/game/study/timer";
import { dayKey } from "@/game/economy/rewards";
import { liveRun } from "@/cloud/live";

/** zustand persist version of the game store (stores/gameStore.ts) */
export const SAVE_VERSION = 8;
const UPLOAD_DELAY_MS = 4000;

type Saved = { profile: Profile; active: unknown; lastOutcome: unknown };

export interface SaveSummary {
  coins: number;
  lifetimeStudyMs: number;
  machines: number;
  parts: number;
  updatedAt: number | null;
}

export type CloudStatus = "off" | "loading" | "signed-out" | "syncing" | "synced" | "offline" | "conflict" | "error";

interface CloudState {
  status: CloudStatus;
  /** account ID while signed in */
  userId: string | null;
  displayName: string;
  lastSyncAt: number | null;
  message: string | null;
  conflict: { local: SaveSummary; remote: SaveSummary } | null;
}

export const useCloud = create<CloudState>(() => ({
  status: "off",
  userId: null,
  displayName: "",
  lastSyncAt: null,
  message: null,
  conflict: null,
}));

const set = (s: Partial<CloudState>) => useCloud.setState(s);

// ---- local bookkeeping per account: last revision seen and a fingerprint of the save at that time ----

const metaKey = (uid: string) => `circuit-sync:${uid}`;
type Meta = { rev: number; hash: string };
const readMeta = (uid: string): Meta | null => {
  try {
    return JSON.parse(localStorage.getItem(metaKey(uid)) ?? "null");
  } catch {
    return null;
  }
};
const writeMeta = (uid: string, m: Meta) => localStorage.setItem(metaKey(uid), JSON.stringify(m));

function localSave(): Saved {
  const s = useGame.getState();
  return { profile: s.profile, active: s.active, lastOutcome: s.lastOutcome };
}

/** FNV-1a over the JSON: enough to tell "changed since last sync" */
function fingerprint(x: unknown): string {
  const str = JSON.stringify(x);
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16) + ":" + str.length;
}

export function summarize(p: Profile, updatedAt: number | null): SaveSummary {
  return {
    coins: p.wallet.coins,
    lifetimeStudyMs: p.lifetimeStudyMs,
    machines: p.machinesOwned.length,
    parts: Object.values(p.parts.owned).filter((n) => n > 0).length,
    updatedAt,
  };
}

/** nothing done on this device yet: no study, no purchases, no running session */
function isPristine(s: ReturnType<typeof useGame.getState>): boolean {
  const p = s.profile;
  return !s.active && p.lifetimeStudyMs === 0 && p.history.length === 0 && p.machinesOwned.length <= 1 && p.customCourses.length === 0 && p.research.length === 0 && p.wallet.coins === STARTING_BALANCE.coins;
}

function device(): string {
  const ua = navigator.userAgent;
  return /iPad/.test(ua) ? "iPad" : /iPhone/.test(ua) ? "iPhone" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac/.test(ua) ? "Mac" : "browser";
}

// ---- remote (SQL functions) ----

const ACCOUNT_KEY = "study-circuit-account";
type Account = { id: string; token: string; name: string };
const readAccount = (): Account | null => {
  try {
    return JSON.parse(localStorage.getItem(ACCOUNT_KEY) ?? "null");
  } catch {
    return null;
  }
};
export const token = () => readAccount()?.token ?? "";

type Row = { data: Saved; save_version: number; rev: number; updated_at: string };

export async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase()!.rpc(fn, args);
  if (error) throw error;
  const r = data as T & { error?: string };
  if (r && typeof r === "object" && r.error === "auth") {
    // the session was ended (logged out elsewhere or expired)
    localStorage.removeItem(ACCOUNT_KEY);
    set({ status: "signed-out", userId: null, displayName: "", conflict: null, message: "ログインが切れました。もう一度ログインしてください" });
    throw new Error("auth");
  }
  if (r && typeof r === "object" && r.error) throw new Error(r.error);
  return r;
}

async function fetchRemote(uid: string): Promise<Row | null> {
  const r = await rpc<Row & { empty?: boolean; name?: string }>("circuit_pull", { p_id: uid, p_token: token() });
  if (r.name) set({ displayName: r.name });
  return r.empty ? null : r;
}

function applyRemote(uid: string, row: Row) {
  const d = row.data;
  useGame.setState({ profile: migrateProfile(d.profile ?? {}), active: (d.active ?? null) as never, lastOutcome: (d.lastOutcome ?? null) as never });
  writeMeta(uid, { rev: row.rev, hash: fingerprint(localSave()) });
}

let pendingRemote: Row | null = null;

async function upload(uid: string, meta: Meta | null): Promise<"ok" | "conflict"> {
  const save = localSave();
  const hash = fingerprint(save);
  if (meta && meta.hash === hash) return "ok";
  const r = await rpc<{ rev?: number; conflict?: boolean }>("circuit_push", {
    p_id: uid,
    p_token: token(),
    p_data: save,
    p_save_version: SAVE_VERSION,
    p_rev: meta?.rev ?? 0,
    p_device: device(),
    p_machine: save.profile.machineId,
    p_study_ms: Math.round(save.profile.lifetimeStudyMs),
  });
  if (r.conflict || !r.rev) return "conflict";
  writeMeta(uid, { rev: r.rev, hash });
  await sendCard(uid).catch(() => undefined);
  await reportSessions(uid).catch(() => undefined);
  return "ok";
}

/**
 * Finished study sessions → the 2-day lap battles (the server counts each session once, and only in battles
 * on that course). Remembered per account so each session is sent once from this device.
 */
async function reportSessions(uid: string) {
  const key = `circuit-reported:${uid}`;
  let sent: string[] = [];
  try {
    sent = JSON.parse(localStorage.getItem(key) ?? "[]");
  } catch {
    sent = [];
  }
  const since = Date.now() - 3 * 86_400_000;
  const todo = useGame
    .getState()
    .profile.history.filter((r) => r.endedAt > since && r.courseId && !sent.includes(r.id))
    .slice(0, 20);
  for (const r of todo) {
    await rpc("circuit_battle_report", {
      p_id: uid,
      p_token: token(),
      p_session: r.id,
      p_course: r.courseId,
      p_started: Math.round(r.startedAt),
      p_ended: Math.round(r.endedAt),
      p_laps: Math.max(0, Math.round(r.laps)),
      p_study_ms: Math.round(r.studyMs),
    });
    sent = [r.id, ...sent].slice(0, 200);
    localStorage.setItem(key, JSON.stringify(sent));
  }
}

/** what friends see: studying / on a break / idle, how long this session, today's study (needs SQL 003) */
async function sendCard(uid: string) {
  const s = useGame.getState();
  const now = Date.now();
  const snap = snapshot(s.active, now);
  const card = {
    status: snap.status === "study" || snap.status === "break" ? snap.status : "idle",
    sessionStudyMs: Math.round(snap.studyMs),
    at: now,
    todayMs: s.profile.day.key === dayKey(now) ? Math.round(s.profile.day.studyMs) : 0,
    dayKey: dayKey(now),
    courseId: s.profile.courseId,
    // laps of the running session so far (from the race view), for battles
    liveLaps: s.active && liveRun.sessionId === s.active.id ? liveRun.laps : 0,
    sessionId: s.active?.id ?? null,
  };
  await rpc("circuit_card", { p_id: uid, p_token: token(), p_card: card });
  // just started studying: tell the lap battle opponents (push, SQL 007; once per session)
  if (card.status === "study" && card.sessionId) {
    const sid = card.sessionId;
    void import("@/cloud/push").then((m) => m.notifyStudyStart(sid)).catch(() => undefined);
  }
}

/** Compare local and cloud, then take / upload / ask. */
export async function reconcile() {
  const { userId: uid } = useCloud.getState();
  if (!uid || !supabase() || useCloud.getState().status === "conflict") return;
  if (!useGame.getState().hydrated) return;
  set({ status: "syncing", message: null });
  try {
    const row = await fetchRemote(uid);
    const meta = readMeta(uid);
    const localHash = fingerprint(localSave());
    if (!row) {
      await upload(uid, null);
    } else if (row.save_version > SAVE_VERSION) {
      set({ status: "error", message: "クラウドのセーブは新しい版のアプリで保存されています。ページを再読み込みして最新版にしてください" });
      return;
    } else {
      // a device that has never been played (no study time, nothing bought) just takes the cloud save
      const localChanged = (!meta && !isPristine(useGame.getState())) || (!!meta && meta.hash !== localHash);
      const remoteChanged = !meta || row.rev !== meta.rev;
      if (!remoteChanged && localChanged) {
        if ((await upload(uid, meta)) === "conflict") return reconcile();
      } else if (remoteChanged && !localChanged) {
        applyRemote(uid, row);
      } else if (remoteChanged && localChanged) {
        if (fingerprint(row.data) === localHash) writeMeta(uid, { rev: row.rev, hash: localHash });
        else if (meta) {
          // this device has synced with the account before: the cloud save is the main one, take it
          applyRemote(uid, row);
          set({ message: "ほかの端末で進んだクラウドのセーブに合わせました" });
        } else {
          pendingRemote = row;
          set({
            status: "conflict",
            conflict: { local: summarize(useGame.getState().profile, null), remote: summarize(migrateProfile(row.data.profile ?? {}), Date.parse(row.updated_at)) },
          });
          return;
        }
      }
    }
    set({ status: "synced", lastSyncAt: Date.now() });
  } catch (e) {
    set({ status: navigator.onLine ? "error" : "offline", message: navigator.onLine ? `同期できませんでした（${(e as Error).message}）` : "オフラインです。つながったら自動で同期します" });
  }
}

/** The player's answer to the conflict question. */
export async function resolveConflict(keep: "local" | "remote") {
  const { userId: uid } = useCloud.getState();
  const row = pendingRemote;
  if (!uid || !row) return;
  pendingRemote = null;
  set({ status: "syncing", conflict: null });
  try {
    if (keep === "remote") applyRemote(uid, row);
    else {
      // upload this device's save over the cloud one (against the revision we just looked at)
      writeMeta(uid, { rev: row.rev, hash: "" });
      if ((await upload(uid, readMeta(uid))) === "conflict") return reconcile();
    }
    set({ status: "synced", lastSyncAt: Date.now() });
  } catch (e) {
    set({ status: "error", message: `同期できませんでした（${(e as Error).message}）` });
  }
}

// ---- account ----

const ID_RULE = /^[a-z0-9_]{3,20}$/;

async function enter(fn: "circuit_signup" | "circuit_login", args: Record<string, unknown>): Promise<string | null> {
  if (!supabase()) return "クラウド保存は使えません";
  try {
    const r = await rpc<Account>(fn, args);
    localStorage.setItem(ACCOUNT_KEY, JSON.stringify({ id: r.id, token: r.token, name: r.name }));
    set({ userId: r.id, displayName: r.name, message: null });
    void reconcile();
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}

export function signUp(id: string, password: string, displayName: string): Promise<string | null> {
  const uid = id.trim().toLowerCase();
  if (!ID_RULE.test(uid)) return Promise.resolve("IDは半角英数字と_で3〜20文字にしてください");
  if (password.length < 6) return Promise.resolve("パスワードは6文字以上にしてください");
  return enter("circuit_signup", { p_id: uid, p_pass: password, p_name: displayName });
}

export function signIn(id: string, password: string): Promise<string | null> {
  return enter("circuit_login", { p_id: id.trim().toLowerCase(), p_pass: password });
}

export async function signOut() {
  const acc = readAccount();
  if (acc && supabase()) await supabase()!.rpc("circuit_logout", { p_id: acc.id, p_token: acc.token }).then(() => undefined, () => undefined);
  localStorage.removeItem(ACCOUNT_KEY);
  set({ status: "signed-out", userId: null, displayName: "", conflict: null, message: null });
}

export async function setDisplayName(name: string): Promise<string | null> {
  const uid = useCloud.getState().userId;
  if (!uid) return "ログインしていません";
  const n = name.trim().slice(0, 20);
  if (!n) return "名前を入力してください";
  try {
    const r = await rpc<{ name: string }>("circuit_set_name", { p_id: uid, p_token: token(), p_name: n });
    set({ displayName: r.name });
    const acc = readAccount();
    if (acc) localStorage.setItem(ACCOUNT_KEY, JSON.stringify({ ...acc, name: r.name }));
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}

// ---- wiring (called once from components/cloud/CloudSync.tsx) ----

let started = false;
let timer: number | undefined;

export function startCloudSync() {
  const sb = supabase();
  if (started || !sb) return;
  started = true;
  const acc = readAccount();
  if (acc) set({ status: "loading", userId: acc.id, displayName: acc.name });
  else set({ status: "signed-out" });

  // wait for the local save to load, then compare
  if (!useGame.getState().hydrated) {
    const un = useGame.subscribe((s) => {
      if (s.hydrated) {
        un();
        void reconcile();
      }
    });
  } else void reconcile();
  // upload a few seconds after the save changes
  useGame.subscribe((s, prev) => {
    if (s.profile === prev.profile && s.active === prev.active && s.lastOutcome === prev.lastOutcome) return;
    const c = useCloud.getState();
    if (!c.userId || c.status === "conflict" || !s.hydrated) return;
    window.clearTimeout(timer);
    timer = window.setTimeout(() => void pushNow(), UPLOAD_DELAY_MS);
  });
  // coming back to the app (another device may have played meanwhile), or back online
  const recheck = () => {
    if (document.visibilityState === "visible") void reconcile();
    else void pushNow();
  };
  document.addEventListener("visibilitychange", recheck);
  // while studying, tell friends the live lap count about once a minute
  window.setInterval(() => {
    const uid = useCloud.getState().userId;
    if (uid && useGame.getState().active && document.visibilityState === "visible") void sendCard(uid).catch(() => undefined);
  }, 60_000);
  window.addEventListener("online", () => void reconcile());
}

export async function pushNow() {
  const { userId: uid, status } = useCloud.getState();
  if (!uid || status === "conflict" || !useGame.getState().hydrated) return;
  window.clearTimeout(timer);
  set({ status: "syncing" });
  try {
    if ((await upload(uid, readMeta(uid))) === "conflict") return reconcile();
    set({ status: "synced", lastSyncAt: Date.now(), message: null });
  } catch (e) {
    set({ status: navigator.onLine ? "error" : "offline", message: navigator.onLine ? `同期できませんでした（${(e as Error).message}）` : "オフラインです。つながったら自動で同期します" });
  }
}
