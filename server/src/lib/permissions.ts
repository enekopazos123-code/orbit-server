import { db } from "../db.js";
import type { ChannelRow, ServerRow } from "./models.js";

export type ConversationType = "channel" | "dm";

export interface ChannelAccess {
  channel: ChannelRow;
  server: ServerRow;
  role: "owner" | "admin" | "member";
}

export interface DmAccess {
  threadId: string;
  otherUserId: string | null;
}

export function getServerAccess(
  serverId: string,
  userId: string,
): { server: ServerRow; role: "owner" | "admin" | "member" } | null {
  const row = db
    .prepare(
      `SELECT s.*, sm.role
       FROM servers s
       JOIN server_members sm ON sm.server_id = s.id
       WHERE s.id = ? AND sm.user_id = ?`,
    )
    .get(serverId, userId) as (ServerRow & { role: "owner" | "admin" | "member" }) | undefined;
  if (!row) return null;
  return { server: row, role: row.role };
}

export function getChannelAccess(channelId: string, userId: string): ChannelAccess | null {
  const row = db
    .prepare(
      `SELECT c.*, s.id AS joined_server_id, s.name AS server_name, s.owner_id,
              s.invite_code, s.is_public, s.created_at AS server_created_at, s.icon_url,
              sm.role
       FROM channels c
       JOIN servers s ON s.id = c.server_id
       JOIN server_members sm ON sm.server_id = s.id
       WHERE c.id = ? AND sm.user_id = ?`,
    )
    .get(channelId, userId) as
    | (ChannelRow & {
        joined_server_id: string;
        server_name: string;
        owner_id: string;
        invite_code: string;
        is_public: number;
        server_created_at: string;
        icon_url: string | null;
        role: "owner" | "admin" | "member";
      })
    | undefined;

  if (!row) return null;

  const channel: ChannelRow = {
    id: row.id,
    server_id: row.server_id,
    name: row.name,
    type: row.type,
    topic: row.topic,
    position: row.position,
    created_at: row.created_at,
  };
  const server: ServerRow = {
    id: row.joined_server_id,
    name: row.server_name,
    icon_url: row.icon_url,
    owner_id: row.owner_id,
    invite_code: row.invite_code,
    is_public: row.is_public,
    created_at: row.server_created_at,
  };
  return { channel, server, role: row.role };
}

export function getDmAccess(threadId: string, userId: string): DmAccess | null {
  const member = db
    .prepare("SELECT thread_id FROM dm_members WHERE thread_id = ? AND user_id = ?")
    .get(threadId, userId);
  if (!member) return null;

  const other = db
    .prepare("SELECT user_id FROM dm_members WHERE thread_id = ? AND user_id != ? LIMIT 1")
    .get(threadId, userId) as { user_id: string } | undefined;

  return { threadId, otherUserId: other?.user_id ?? null };
}

export function getConversationAccess(
  type: ConversationType,
  conversationId: string,
  userId: string,
): { serverId: string | null; role: "owner" | "admin" | "member" | null } | null {
  if (type === "channel") {
    const access = getChannelAccess(conversationId, userId);
    if (!access) return null;
    return { serverId: access.server.id, role: access.role };
  }
  const dm = getDmAccess(conversationId, userId);
  if (!dm) return null;
  return { serverId: null, role: null };
}

export function canManageServer(role: "owner" | "admin" | "member"): boolean {
  return role === "owner" || role === "admin";
}

export function getConversationUserIds(type: ConversationType, conversationId: string): string[] {
  if (type === "channel") {
    const rows = db
      .prepare(
        `SELECT sm.user_id
         FROM server_members sm
         JOIN channels c ON c.server_id = sm.server_id
         WHERE c.id = ?`,
      )
      .all(conversationId) as Array<{ user_id: string }>;
    return rows.map((row) => row.user_id);
  }

  const rows = db
    .prepare("SELECT user_id FROM dm_members WHERE thread_id = ?")
    .all(conversationId) as Array<{ user_id: string }>;
  return rows.map((row) => row.user_id);
}

export function dmPairKey(a: string, b: string): string {
  return [a, b].sort().join(":");
}
