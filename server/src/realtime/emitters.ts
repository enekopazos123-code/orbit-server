import type { Server } from "socket.io";
import { db } from "../db.js";
import { getConversationUserIds, type ConversationType } from "../lib/permissions.js";
import { userRoom } from "./rooms.js";

export function emitToUsers(
  io: Server,
  userIds: string[],
  event: string,
  payload: unknown,
): void {
  for (const userId of new Set(userIds)) {
    io.to(userRoom(userId)).emit(event, payload);
  }
}

export function emitToConversation(
  io: Server,
  type: ConversationType,
  conversationId: string,
  event: string,
  payload: unknown,
): void {
  emitToUsers(io, getConversationUserIds(type, conversationId), event, payload);
}

export function emitToServerMembers(
  io: Server,
  serverId: string,
  event: string,
  payload: unknown,
): void {
  const rows = db
    .prepare("SELECT user_id FROM server_members WHERE server_id = ?")
    .all(serverId) as Array<{ user_id: string }>;
  emitToUsers(
    io,
    rows.map((row) => row.user_id),
    event,
    payload,
  );
}

export function serverMemberIds(serverId: string): string[] {
  const rows = db
    .prepare("SELECT user_id FROM server_members WHERE server_id = ?")
    .all(serverId) as Array<{ user_id: string }>;
  return rows.map((row) => row.user_id);
}
