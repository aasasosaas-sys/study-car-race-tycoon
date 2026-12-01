/** Friends and the study-time ranking (SQL functions from database/supabase/003_*.sql). */
import { rpc, token, useCloud } from "@/cloud/sync";

export interface FriendCard {
  status?: "study" | "break" | "idle";
  sessionStudyMs?: number;
  at?: number;
  todayMs?: number;
  dayKey?: string;
  courseId?: string;
}

export interface Friend {
  id: string;
  name: string;
  me: boolean;
  machine: string | null;
  totalMs: number;
  card: FriendCard;
  updatedAt: string | null;
}

export interface RankRow {
  rank: number;
  id: string;
  name: string;
  machine: string | null;
  totalMs: number;
  me: boolean;
}

const uid = () => {
  const id = useCloud.getState().userId;
  if (!id) throw new Error("ログインしてください");
  return id;
};

export async function listFriends(): Promise<Friend[]> {
  return (await rpc<{ friends: Friend[] }>("circuit_friends_list", { p_id: uid(), p_token: token() })).friends ?? [];
}

export async function addFriend(friendId: string): Promise<string> {
  const r = await rpc<{ name: string }>("circuit_friend_add", { p_id: uid(), p_token: token(), p_friend: friendId.trim().toLowerCase() });
  return r.name;
}

export async function removeFriend(friendId: string): Promise<void> {
  await rpc("circuit_friend_remove", { p_id: uid(), p_token: token(), p_friend: friendId });
}

export async function ranking(scope: "friends" | "all"): Promise<{ rows: RankRow[]; me?: number | null }> {
  const r = await rpc<{ rows: RankRow[]; me?: number | null }>("circuit_ranking", { p_id: uid(), p_token: token(), p_scope: scope });
  return { rows: r.rows ?? [], me: r.me };
}

/** live study time of a friend's running session: the card's value plus the time since it was sent */
export function liveSessionMs(c: FriendCard, now: number): number {
  const base = c.sessionStudyMs ?? 0;
  return c.status === "study" && c.at ? base + Math.max(0, now - c.at) : base;
}
