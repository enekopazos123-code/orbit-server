import { db } from "../db.js";
import { toPublicChannel, toPublicUser, type ChannelRow, type ServerRow, type UserRow } from "./models.js";
import { getUnreadCount } from "./serializers.js";

export interface ServerSummary {
  id: string;
  name: string;
  iconUrl: string | null;
  ownerId: string;
  inviteCode: string;
  isPublic: boolean;
  createdAt: string;
  role: "owner" | "admin" | "member";
  memberCount: number;
  channels: ReturnType<typeof toPublicChannel>[];
  unread: number;
  unreadByChannel: Record<string, number>;
}

export function getServerSummary(serverId: string, userId: string): ServerSummary | null {
  const row = db
    .prepare(
      `SELECT s.*, sm.role,
              (SELECT COUNT(*) FROM server_members sm2 WHERE sm2.server_id = s.id) AS member_count
       FROM servers s
       JOIN server_members sm ON sm.server_id = s.id
       WHERE s.id = ? AND sm.user_id = ?`,
    )
    .get(serverId, userId) as
    | (ServerRow & { role: "owner" | "admin" | "member"; member_count: number })
    | undefined;

  if (!row) return null;

  const channels = db
    .prepare(
      "SELECT * FROM channels WHERE server_id = ? ORDER BY position ASC, name ASC",
    )
    .all(serverId) as unknown as ChannelRow[];

  let unread = 0;
  const unreadByChannel: Record<string, number> = {};
  for (const channel of channels) {
    if (channel.type === "text") {
      const count = getUnreadCount("channel", channel.id, userId);
      unreadByChannel[channel.id] = count;
      unread += count;
    }
  }

  return {
    id: row.id,
    name: row.name,
    iconUrl: row.icon_url,
    ownerId: row.owner_id,
    inviteCode: row.invite_code,
    isPublic: Boolean(row.is_public),
    createdAt: row.created_at,
    role: row.role,
    memberCount: row.member_count,
    channels: channels.map(toPublicChannel),
    unread,
    unreadByChannel,
  };
}

export function listServerSummaries(userId: string): ServerSummary[] {
  const rows = db
    .prepare(
      `SELECT server_id FROM server_members
       WHERE user_id = ? ORDER BY joined_at ASC`,
    )
    .all(userId) as Array<{ server_id: string }>;

  return rows
    .map((row) => getServerSummary(row.server_id, userId))
    .filter((server): server is ServerSummary => Boolean(server));
}

export function getServerMembers(serverId: string) {
  const rows = db
    .prepare(
      `SELECT u.*, sm.role, sm.joined_at
       FROM server_members sm
       JOIN users u ON u.id = sm.user_id
       WHERE sm.server_id = ?
       ORDER BY CASE sm.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END,
                u.display_name COLLATE NOCASE ASC`,
    )
    .all(serverId) as unknown as Array<UserRow & { role: string; joined_at: string }>;

  return rows.map((row) => ({
    user: toPublicUser(row),
    role: row.role,
    joinedAt: row.joined_at,
  }));
}
