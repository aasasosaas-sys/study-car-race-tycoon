/**
 * Lap battle notifications (Web Push): "your opponent started studying".
 *  - Receiving: only in the installed web app (home screen, display-mode standalone). There the player can
 *    turn it on (the browser asks for permission); the subscription is stored in circuit_push_subs (SQL 007).
 *  - Sending: when this player's study session starts, the app asks the Edge Function "circuit-notify"
 *    (supabase/functions/circuit-notify) once per session; the database picks the opponents of the running
 *    battles and refuses a second notice for the same session.
 * The VAPID public key is public by design; the private key is an Edge Function secret only.
 */
import { supabase } from "@/lib/supabase";
import { rpc, token, useCloud } from "@/cloud/sync";
import { BASE_PATH } from "@/lib/assetPath";

export const VAPID_PUBLIC_KEY = "BEgCCQEcwiSzdLEfZpBwqMGFu_mHGM3_AazrigXhkwS_qAjnSOztWPSLnCzzq9JLp4xtLYImxfAOOoKrvd2YtMk";
const SENT_KEY = "circuit-push-sent";

/** Opened from the home screen as an app (not a browser tab). */
export function isWebApp(): boolean {
  if (typeof window === "undefined") return false;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return window.matchMedia?.("(display-mode: standalone)").matches || (navigator as any).standalone === true;
}

export function pushSupported(): boolean {
  return typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

function keyBytes(b64url: string): Uint8Array<ArrayBuffer> {
  const s = atob(b64url.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (b64url.length % 4)) % 4));
  const out = new Uint8Array(new ArrayBuffer(s.length));
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

async function registration(): Promise<ServiceWorkerRegistration> {
  const existing = await navigator.serviceWorker.getRegistration(`${BASE_PATH}/`);
  return existing ?? navigator.serviceWorker.register(`${BASE_PATH}/sw.js`, { scope: `${BASE_PATH}/` });
}

/** Is this device subscribed right now? */
export async function pushEnabled(): Promise<boolean> {
  if (!pushSupported() || Notification.permission !== "granted") return false;
  const reg = await navigator.serviceWorker.getRegistration(`${BASE_PATH}/`);
  return !!(await reg?.pushManager.getSubscription());
}

/** Turn notifications on (must be called from a tap: iOS only asks for permission then). */
export async function enablePush(): Promise<void> {
  const id = useCloud.getState().userId;
  if (!id) throw new Error("ログインしてください");
  if (!isWebApp()) throw new Error("ホーム画面に追加したアプリから開いてください");
  if (!pushSupported()) throw new Error("この端末では通知を使えません");
  const perm = await Notification.requestPermission();
  if (perm !== "granted") throw new Error("通知が許可されませんでした（端末の設定で許可できます）");
  const reg = await registration();
  await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_PUBLIC_KEY) }));
  const j = sub.toJSON();
  await rpc("circuit_push_subscribe", { p_id: id, p_token: token(), p_endpoint: sub.endpoint, p_p256dh: j.keys?.p256dh ?? "", p_auth: j.keys?.auth ?? "" });
}

export async function disablePush(): Promise<void> {
  const reg = await navigator.serviceWorker.getRegistration(`${BASE_PATH}/`);
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  const id = useCloud.getState().userId;
  if (id) await rpc("circuit_push_unsubscribe", { p_id: id, p_token: token(), p_endpoint: sub.endpoint }).catch(() => undefined);
  await sub.unsubscribe();
}

/** This player's session `sessionId` is studying: tell the battle opponents (once per session). */
export async function notifyStudyStart(sessionId: string): Promise<void> {
  const id = useCloud.getState().userId;
  const sb = supabase();
  if (!id || !sb || localStorage.getItem(SENT_KEY) === sessionId) return;
  localStorage.setItem(SENT_KEY, sessionId);
  await sb.functions.invoke("circuit-notify", { body: { id, token: token() } }).catch(() => undefined);
}
