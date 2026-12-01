/** Friends, the study-time ranking (SQL 003), lap battles and time-attack ghosts (SQL 004). */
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

/**
 * Friend request (SQL 008): sending one does not make you friends; the other player must accept, or have
 * sent you a request too (then you become friends at once: `friend: true`).
 */
export async function addFriend(friendId: string): Promise<{ name: string; friend: boolean }> {
  const r = await rpc<{ name: string; friend?: boolean }>("circuit_friend_add", { p_id: uid(), p_token: token(), p_friend: friendId.trim().toLowerCase() });
  return { name: r.name, friend: !!r.friend };
}

/** the message to show after `addFriend` */
export const requestNote = (r: { name: string; friend: boolean }) =>
  r.friend ? `${r.name} さんとフレンドになりました` : `${r.name} さんにフレンド申し込みを送りました（相手が承認するとフレンドになります）`;

export interface FriendRequest {
  id: string;
  name: string;
  at: string;
}

export async function friendRequests(): Promise<{ accept: boolean; incoming: FriendRequest[]; outgoing: FriendRequest[] }> {
  const r = await rpc<{ accept?: boolean; incoming?: FriendRequest[]; outgoing?: FriendRequest[] }>("circuit_friend_requests_list", { p_id: uid(), p_token: token() });
  return { accept: r.accept !== false, incoming: r.incoming ?? [], outgoing: r.outgoing ?? [] };
}

export async function answerRequest(from: string, accept: boolean): Promise<void> {
  await rpc("circuit_friend_answer", { p_id: uid(), p_token: token(), p_from: from, p_accept: accept });
}

export async function cancelRequest(to: string): Promise<void> {
  await rpc("circuit_friend_cancel", { p_id: uid(), p_token: token(), p_to: to });
}

/** settings: accept friend requests or not (off also clears the waiting requests) */
export async function setAcceptRequests(accept: boolean): Promise<void> {
  await rpc("circuit_friend_accepting", { p_id: uid(), p_token: token(), p_accept: accept });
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

// ---- 2-day lap battles (SQL 004) ----

export interface BattleMember {
  id: string;
  name: string;
  me: boolean;
  laps: number;
  studyMs: number;
  machine: string | null;
  card: FriendCard & { liveLaps?: number; sessionId?: string | null };
}

export interface Battle {
  id: string;
  course: string;
  title: string;
  createdBy: string;
  startsAt: string;
  endsAt: string;
  members: BattleMember[];
}

export async function myBattles(): Promise<Battle[]> {
  return (await rpc<{ battles: Battle[] }>("circuit_battles_mine", { p_id: uid(), p_token: token() })).battles ?? [];
}

export async function createBattle(course: string, title: string, members: string[]): Promise<string> {
  return (await rpc<{ id: string }>("circuit_battle_create", { p_id: uid(), p_token: token(), p_course: course, p_title: title, p_members: members })).id;
}

/**
 * Laps a member is running right now on the battle's course (not yet counted: the session is still going),
 * from their status card (sent about once a minute while studying).
 */
export function liveBattleLaps(m: BattleMember, b: Battle, now: number): number {
  const c = m.card ?? {};
  if (!c.sessionId || (c.status !== "study" && c.status !== "break") || c.courseId !== b.course) return 0;
  if (!c.at || now - c.at > 15 * 60_000 || c.at < Date.parse(b.startsAt) || c.at > Date.parse(b.endsAt)) return 0;
  return c.liveLaps ?? 0;
}

// ---- time attack ghosts (SQL 004) ----

export interface GhostRow {
  id: string;
  name: string;
  totalMs: number;
  lapMs: number[];
  machine: string | null;
  simVersion: number;
  updatedAt: string;
  me: boolean;
  friend: boolean;
  rank: number;
}

/** how the ghost's machine looks: parts, paint, body work (machining bench) and the 3D model it is built on */
export interface GhostLook {
  equipped?: Record<string, string>;
  paint?: string;
  nickname?: string;
  model?: string;
  work?: import("@/game/custom/machining").MachineWork;
  /** completed research (it changes the machine too) */
  research?: string[];
}

export interface Ghost {
  id: string;
  name: string;
  totalMs: number;
  lapMs: number[];
  machine: string | null;
  look: GhostLook;
  trace: import("@/game/timeattack/run").TaTrace;
  simVersion: number;
}

export async function ghostBoard(course: string): Promise<GhostRow[]> {
  return (await rpc<{ rows: GhostRow[] }>("circuit_ghost_board", { p_id: uid(), p_token: token(), p_course: course })).rows ?? [];
}

export async function getGhost(course: string, account: string): Promise<Ghost> {
  return rpc<Ghost>("circuit_ghost_get", { p_id: uid(), p_token: token(), p_course: course, p_account: account });
}

export async function submitGhost(args: { course: string; totalMs: number; lapMs: number[]; machine: string; look: Ghost["look"]; trace: Ghost["trace"]; simVersion: number }): Promise<{ best: boolean; totalMs: number }> {
  const r = await rpc<{ best: boolean; total_ms: number }>("circuit_ghost_submit", {
    p_id: uid(),
    p_token: token(),
    p_course: args.course,
    p_total_ms: args.totalMs,
    p_lap_ms: args.lapMs,
    p_machine: args.machine,
    p_look: args.look,
    p_trace: args.trace,
    p_sim_version: args.simVersion,
  });
  return { best: r.best, totalMs: r.total_ms };
}

/** the national top n (different players) of a course, with their machines and runs (SQL 005) */
export async function ghostTop(course: string, n = 5): Promise<(Ghost & { me: boolean; rank: number })[]> {
  return (await rpc<{ ghosts: (Ghost & { me: boolean; rank: number })[] }>("circuit_ghost_top", { p_id: uid(), p_token: token(), p_course: course, p_n: n })).ghosts ?? [];
}

// ---- shared (player-made) courses, friends only (SQL 006) ----

export interface SharedCourse {
  id: string;
  localId: string;
  name: string;
  data: import("@/game/circuits/course").Course;
  owner: string;
  ownerName: string;
  mine: boolean;
  updatedAt: string;
  runners: number;
  best: number | null;
}

/** course id used for a shared course everywhere in the game (ghosts, records) */
export const sharedCourseId = (id: string) => `shared-${id}`;

export async function sharedCourses(): Promise<SharedCourse[]> {
  return (await rpc<{ courses: SharedCourse[] }>("circuit_courses_shared", { p_id: uid(), p_token: token() })).courses ?? [];
}

export async function publishCourse(localId: string, name: string, course: import("@/game/circuits/course").Course): Promise<string> {
  return (await rpc<{ id: string }>("circuit_course_publish", { p_id: uid(), p_token: token(), p_local_id: localId, p_name: name, p_data: course })).id;
}

export async function unpublishCourse(id: string): Promise<void> {
  await rpc("circuit_course_unpublish", { p_id: uid(), p_token: token(), p_course: id });
}

/** ghosts on a shared course: me and my friends (fastest first, with their runs) */
export async function sharedGhosts(courseId: string): Promise<(Ghost & { me: boolean; rank: number })[]> {
  return (await rpc<{ ghosts: (Ghost & { me: boolean; rank: number })[] }>("circuit_shared_ghosts", { p_id: uid(), p_token: token(), p_course: courseId })).ghosts ?? [];
}
