import { db } from "../db.js";
import type { MessageRow, UserRow } from "./models.js";
import { toPublicUser } from "./models.js";
import { getUnreadCount, hydrateMessages, type PublicMessage } from "./serializers.js";

export function createDmThread(userA: string, userB: string): string {
  const pairKey = [userA, userB].sort().join(":");
  const existing = db
    .prepare("SELECT id FROM dm_threads WHERE pair_key = ?")
    .get(pairKey) as { id: string } | undefined;
  if (existing) return existing.id;

  const id = `dm_${pairKey.replace(/[^a-z0-9]/gi, "").slice(0, 24)}_${Math.random()
    .toString(36)
    .slice(2, 8)}`;
  const now = new Date().toISOString();
  db.prepare("INSERT INTO dm_threads (id, pair_key, created_at) VALUES (?, ?, ?)").run(
    id,
    pairKey,
    now,
  );
  db.prepare("INSERT INTO dm_members (thread_id, user_id) VALUES (?, ?)").run(id, userA);
  db.prepare("INSERT INTO dm_members (thread_id, user_id) VALUES (?, ?)").run(id, userB);
  return id;
}

export interface DmSummary {
  id: string;
  createdAt: string;
  otherUser: ReturnType<typeof toPublicUser>;
  lastMessage: PublicMessage | null;
  unread: number;
}

export function getDmSummary(threadId: string, viewerId: string): DmSummary | null {
  const other = db
    .prepare(
      `SELECT u.* FROM dm_members me
       JOIN dm_members other ON other.thread_id = me.thread_id AND other.user_id != me.user_id
       JOIN users u ON u.id = other.user_id
       WHERE me.thread_id = ? AND me.user_id = ?`,
    )
    .get(threadId, viewerId) as UserRow | undefined;
  if (!other) return null;

  const thread = db
    .prepare("SELECT id, created_at FROM dm_threads WHERE id = ?")
    .get(threadId) as { id: string; created_at: string } | undefined;
  if (!thread) return null;

  const last = db
    .prepare(
      `SELECT * FROM messages
       WHERE conversation_type = 'dm' AND conversation_id = ?
       ORDER BY seq DESC LIMIT 1`,
    )
    .get(threadId) as MessageRow | undefined;

  return {
    id: thread.id,
    createdAt: thread.created_at,
    otherUser: toPublicUser(other),
    lastMessage: last ? hydrateMessages([last])[0] : null,
    unread: getUnreadCount("dm", threadId, viewerId),
  };
}

export function listDmsForUser(viewerId: string): DmSummary[] {
  const rows = db
    .prepare(
      `SELECT t.id FROM dm_threads t
       JOIN dm_members m ON m.thread_id = t.id
       WHERE m.user_id = ?
       ORDER BY t.created_at ASC`,
    )
    .all(viewerId) as Array<{ id: string }>;

  return rows
    .map((row) => getDmSummary(row.id, viewerId))
    .filter((row): row is DmSummary => Boolean(row))
    .sort((a, b) => {
      const aTime = a.lastMessage?.createdAt ?? a.createdAt;
      const bTime = b.lastMessage?.createdAt ?? b.createdAt;
      return bTime.localeCompare(aTime);
    });
}
