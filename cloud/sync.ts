/**
 * Cloud save: the game state (profile, the running study session, last result) is kept in Supabase per
 * account (table circuit_saves), so the same save continues on every device you sign in on.
 *
 * - The local IndexedDB save stays the working copy (the game still runs offline / signed out).
 * - Each upload carries a revision; an upload only succeeds against the revision this device last saw
 *   (optimistic lock), so two devices never silently overwrite each other.
 * - On sign-in, focus or a failed upload the remote save is compared with the local one:
 *   only the cloud changed → take it; only this device changed → upload; both changed (or first time on
 *   this device and they differ) → ask the player which one to keep.
 * - The public player card (circuit_players: name, machine, total study time) is updated with each upload,
 *   for friends / online features later.
 */
import { create } from "zustand";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import { useGame } from "@/stores/gameStore";
import { migrateProfile, type Profile } from "@/game/player/profile";
import { STARTING_BALANCE } from "@/game/config/economy";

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
  email: string | null;
  userId: string | null;
  displayName: string;
  lastSyncAt: number | null;
  message: string | null;
  conflict: { local: SaveSummary; remote: SaveSummary } | null;
}

export const useCloud = create<CloudState>(() => ({
  status: "off",
  email: null,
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

// ---- remote ----

type Row = { data: Saved; save_version: number; rev: number; updated_at: string };

async function fetchRemote(uid: string): Promise<Row | null> {
  const sb = supabase()!;
  const { data, error } = await sb.from("circuit_saves").select("data, save_version, rev, updated_at").eq("user_id", uid).maybeSingle();
  if (error) throw error;
  return (data as Row | null) ?? null;
}

function applyRemote(uid: string, row: Row) {
  const d = row.data;
  useGame.setState({ profile: migrateProfile(d.profile ?? {}), active: (d.active ?? null) as never, lastOutcome: (d.lastOutcome ?? null) as never });
  writeMeta(uid, { rev: row.rev, hash: fingerprint(localSave()) });
}

let pendingRemote: Row | null = null;

async function upload(uid: string, meta: Meta | null): Promise<"ok" | "conflict"> {
  const sb = supabase()!;
  const save = localSave();
  const hash = fingerprint(save);
  if (meta && meta.hash === hash) return "ok";
  const now = new Date().toISOString();
  if (!meta) {
    const { error } = await sb.from("circuit_saves").insert({ user_id: uid, data: save, save_version: SAVE_VERSION, rev: 1, device: device(), updated_at: now });
    if (error) {
      if (error.code === "23505") return "conflict"; // someone (another device) created it first
      throw error;
    }
    writeMeta(uid, { rev: 1, hash });
  } else {
    const { data, error } = await sb
      .from("circuit_saves")
      .update({ data: save, save_version: SAVE_VERSION, rev: meta.rev + 1, device: device(), updated_at: now })
      .eq("user_id", uid)
      .eq("rev", meta.rev)
      .select("rev");
    if (error) throw error;
    if (!data?.length) return "conflict";
    writeMeta(uid, { rev: meta.rev + 1, hash });
  }
  await updatePlayerCard(uid, save.profile);
  return "ok";
}

async function updatePlayerCard(uid: string, p: Profile) {
  const name = useCloud.getState().displayName.trim() || "レーサー";
  await supabase()!
    .from("circuit_players")
    .upsert({ user_id: uid, display_name: name.slice(0, 20), machine_id: p.machineId, total_study_ms: Math.round(p.lifetimeStudyMs), updated_at: new Date().toISOString() });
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
        else {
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

export async function signUp(email: string, password: string, displayName: string): Promise<string | null> {
  const sb = supabase();
  if (!sb) return "クラウド保存は使えません";
  const redirect = `${location.origin}${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/settings`;
  const { data, error } = await sb.auth.signUp({ email, password, options: { data: { display_name: displayName }, emailRedirectTo: redirect } });
  if (error) return authError(error.message);
  if (!data.session) return "確認メールを送りました。メールのリンクを開いてから、ここでログインしてください";
  return null;
}

export async function signIn(email: string, password: string): Promise<string | null> {
  const sb = supabase();
  if (!sb) return "クラウド保存は使えません";
  const { error } = await sb.auth.signInWithPassword({ email, password });
  return error ? authError(error.message) : null;
}

export async function signOut() {
  await supabase()?.auth.signOut();
}

export async function setDisplayName(name: string): Promise<string | null> {
  const sb = supabase();
  const uid = useCloud.getState().userId;
  if (!sb || !uid) return "ログインしていません";
  const n = name.trim().slice(0, 20);
  if (!n) return "名前を入力してください";
  const { error } = await sb.auth.updateUser({ data: { display_name: n } });
  if (error) return error.message;
  set({ displayName: n });
  await updatePlayerCard(uid, useGame.getState().profile);
  return null;
}

function authError(m: string): string {
  if (/Invalid login credentials/i.test(m)) return "メールアドレスかパスワードが違います";
  if (/Email not confirmed/i.test(m)) return "メールの確認がまだです。届いたメールのリンクを開いてください";
  if (/already registered/i.test(m)) return "このメールアドレスはもう登録されています。ログインしてください";
  if (/Password should be at least/i.test(m)) return "パスワードは6文字以上にしてください";
  if (/rate limit/i.test(m)) return "短い時間に何度も試したため、しばらく待ってからもう一度試してください";
  return m;
}

// ---- wiring (called once from components/cloud/CloudSync.tsx) ----

let started = false;
let timer: number | undefined;

function onSession(session: Session | null) {
  if (!session) {
    set({ status: "signed-out", email: null, userId: null, displayName: "", conflict: null });
    return;
  }
  const u = session.user;
  const changed = useCloud.getState().userId !== u.id;
  set({ email: u.email ?? null, userId: u.id, displayName: String(u.user_metadata?.display_name ?? useCloud.getState().displayName ?? "") });
  if (changed) void reconcile();
}

export function startCloudSync() {
  const sb = supabase();
  if (started || !sb) return;
  started = true;
  set({ status: "loading" });
  sb.auth.getSession().then(({ data }) => onSession(data.session));
  sb.auth.onAuthStateChange((_event, session) => onSession(session));

  // wait for the local save to load, then compare
  if (!useGame.getState().hydrated) {
    const un = useGame.subscribe((s) => {
      if (s.hydrated) {
        un();
        void reconcile();
      }
    });
  }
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
