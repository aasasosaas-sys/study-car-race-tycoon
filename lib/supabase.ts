/**
 * Supabase client (browser only). The project is the shared "benkyo-quest" one; this game's tables start
 * with circuit_ (see database/supabase/). The URL and the publishable key are public by design (they ship
 * to every browser); what protects the data is row level security: each account reads and writes only
 * its own save. Override with NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://umbhnuthgduedqwummes.supabase.co";
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_oziI--e4MEe-ajxMZhW6iQ_6pm_ONA7";

let client: SupabaseClient | null = null;

export function supabase(): SupabaseClient | null {
  if (typeof window === "undefined" || !URL || !KEY) return null;
  client ??= createClient(URL, KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: "study-circuit-auth" },
  });
  return client;
}
