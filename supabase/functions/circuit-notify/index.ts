// 勉強サーキット: tells everyone in my running lap battles that I started studying (Web Push).
// Called by the app (cloud/push.ts) right after a study session starts, with the player's id + session token.
// The database decides who gets it, at most once per study session (circuit_push_targets, SQL 007).
// Secrets: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY (set in the Supabase dashboard). Deployed with verify_jwt off:
// the app has no Supabase JWT, it authenticates with its own id + token, checked in the database.
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  let id = "", token = "";
  try {
    const b = await req.json();
    id = String(b.id ?? "").slice(0, 40);
    token = String(b.token ?? "").slice(0, 200);
  } catch {
    return json({ error: "body" }, 400);
  }
  const pub = Deno.env.get("VAPID_PUBLIC_KEY");
  const priv = Deno.env.get("VAPID_PRIVATE_KEY");
  if (!pub || !priv) return json({ error: "push not configured" }, 503);
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data, error } = await sb.rpc("circuit_push_targets", { p_id: id, p_token: token });
  if (error) return json({ error: "db" }, 500);
  if (data?.error) return json({ error: data.error }, 401);
  const targets: { endpoint: string; p256dh: string; auth: string; battle: string }[] = data?.targets ?? [];
  if (!targets.length) return json({ sent: 0 });
  webpush.setVapidDetails("https://aasasosaas-sys.github.io/study-car-race-tycoon/", pub, priv);
  const name = String(data.name ?? "フレンド");
  let sent = 0;
  await Promise.all(
    targets.map(async (t) => {
      const payload = JSON.stringify({
        title: "周回勝負",
        body: `${name}さんが勉強を始めました${t.battle ? `（${t.battle}）` : ""}`,
        url: "friends/?tab=battles",
        tag: `battle-start-${id}`,
      });
      try {
        await webpush.sendNotification({ endpoint: t.endpoint, keys: { p256dh: t.p256dh, auth: t.auth } }, payload, { TTL: 1800, urgency: "high" });
        sent++;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        // the device unsubscribed / the app was removed
        if (code === 404 || code === 410) await sb.rpc("circuit_push_drop", { p_endpoint: t.endpoint });
      }
    }),
  );
  return json({ sent });
});
