import { db } from "../db.js";
import { HttpError } from "./http.js";
import { makeId } from "./ids.js";
import type { MessageRow, UploadRow } from "./models.js";
import {
  getConversationAccess,
  getChannelAccess,
  getConversationUserIds,
  type ConversationType,
} from "./permissions.js";
import {
  getMessageById,
  getUnreadCount,
  hydrateMessages,
  type PublicMessage,
  type PublicReaction,
} from "./serializers.js";

export interface CreateMessageInput {
  type: ConversationType;
  conversationId: string;
  userId: string;
  content?: string;
  uploadId?: string | null;
  replyToId?: string | null;
}

function assertAccess(type: ConversationType, conversationId: string, userId: string) {
  const access = getConversationAccess(type, conversationId, userId);
  if (!access) {
    throw new HttpError(403, "No tienes acceso a esta conversación.", "forbidden");
  }
  return access;
}

export function createMessage(input: CreateMessageInput): PublicMessage {
  assertAccess(input.type, input.conversationId, input.userId);

  const content = (input.content ?? "").trim();
  if (!content && !input.uploadId) {
    throw new HttpError(400, "El mensaje está vacío.", "empty_message");
  }
  if (content.length > 4000) {
    throw new HttpError(400, "El mensaje supera los 4000 caracteres.", "message_too_long");
  }

  let uploadId: string | null = null;
  if (input.uploadId) {
    const upload = db
      .prepare("SELECT id FROM uploads WHERE id = ? AND user_id = ?")
      .get(input.uploadId, input.userId) as { id: string } | undefined;
    if (!upload) {
      throw new HttpError(400, "El archivo adjunto no es válido.", "invalid_upload");
    }
    uploadId = upload.id;
  }

  let replyToId: string | null = null;
  if (input.replyToId) {
    const reply = db
      .prepare(
        `SELECT id FROM messages
         WHERE id = ? AND conversation_type = ? AND conversation_id = ?`,
      )
      .get(input.replyToId, input.type, input.conversationId) as { id: string } | undefined;
    if (reply) replyToId = reply.id;
  }

  const id = makeId("msg");
  const createdAt = new Date().toISOString();

  db.prepare(
    `INSERT INTO messages
      (id, conversation_type, conversation_id, author_id, content, upload_id, reply_to_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, input.type, input.conversationId, input.userId, content, uploadId, replyToId, createdAt);

  const row = db
    .prepare("SELECT * FROM messages WHERE id = ?")
    .get(id) as unknown as MessageRow;
  markRead(input.type, input.conversationId, input.userId, row.seq);
  return hydrateMessages([row])[0];
}

export function listMessages(
  type: ConversationType,
  conversationId: string,
  userId: string,
  beforeSeq?: number,
  limit = 50,
): { messages: PublicMessage[]; hasMore: boolean } {
  assertAccess(type, conversationId, userId);
  const safeLimit = Math.min(100, Math.max(1, limit));

  const rows = (
    beforeSeq && beforeSeq > 0
      ? db
          .prepare(
            `SELECT * FROM messages
             WHERE conversation_type = ? AND conversation_id = ? AND seq < ?
             ORDER BY seq DESC LIMIT ?`,
          )
          .all(type, conversationId, beforeSeq, safeLimit + 1)
      : db
          .prepare(
            `SELECT * FROM messages
             WHERE conversation_type = ? AND conversation_id = ?
             ORDER BY seq DESC LIMIT ?`,
          )
          .all(type, conversationId, safeLimit + 1)
  ) as unknown as MessageRow[];

  const hasMore = rows.length > safeLimit;
  const page = hasMore ? rows.slice(0, safeLimit) : rows;
  page.reverse();
  return { messages: hydrateMessages(page), hasMore };
}

export function editMessage(
  messageId: string,
  userId: string,
  content: string,
): PublicMessage {
  const row = db.prepare("SELECT * FROM messages WHERE id = ?").get(messageId) as
    | MessageRow
    | undefined;
  if (!row) throw new HttpError(404, "El mensaje no existe.", "message_not_found");
  assertAccess(row.conversation_type, row.conversation_id, userId);
  if (row.author_id !== userId) {
    throw new HttpError(403, "Solo puedes editar tus propios mensajes.", "forbidden");
  }

  const clean = content.trim();
  if (!clean) throw new HttpError(400, "El mensaje no puede quedar vacío.", "empty_message");
  if (clean.length > 4000) {
    throw new HttpError(400, "El mensaje supera los 4000 caracteres.", "message_too_long");
  }

  db.prepare("UPDATE messages SET content = ?, edited_at = ? WHERE id = ?").run(
    clean,
    new Date().toISOString(),
    messageId,
  );
  return getMessageById(messageId)!;
}

export function deleteMessage(
  messageId: string,
  userId: string,
): { conversationType: ConversationType; conversationId: string } {
  const row = db.prepare("SELECT * FROM messages WHERE id = ?").get(messageId) as
    | MessageRow
    | undefined;
  if (!row) throw new HttpError(404, "El mensaje no existe.", "message_not_found");

  const type = row.conversation_type;
  const conversationId = row.conversation_id;
  let allowed = row.author_id === userId;

  if (!allowed && type === "channel") {
    const access = getChannelAccess(conversationId, userId);
    allowed = Boolean(access && (access.role === "owner" || access.role === "admin"));
  }

  if (!allowed) {
    throw new HttpError(403, "No puedes eliminar este mensaje.", "forbidden");
  }

  db.prepare("DELETE FROM messages WHERE id = ?").run(messageId);
  return { conversationType: type, conversationId };
}

export function getReactions(messageId: string): PublicReaction[] {
  const rows = db
    .prepare(
      `SELECT emoji, user_id FROM reactions
       WHERE message_id = ? ORDER BY created_at ASC`,
    )
    .all(messageId) as unknown as Array<{ emoji: string; user_id: string }>;

  const grouped = new Map<string, string[]>();
  for (const row of rows) {
    const users = grouped.get(row.emoji) ?? [];
    users.push(row.user_id);
    grouped.set(row.emoji, users);
  }
  return [...grouped.entries()].map(([emoji, users]) => ({ emoji, users }));
}

export function toggleReaction(
  messageId: string,
  userId: string,
  emoji: string,
): { active: boolean; reactions: PublicReaction[]; message: MessageRow } {
  const row = db.prepare("SELECT * FROM messages WHERE id = ?").get(messageId) as
    | MessageRow
    | undefined;
  if (!row) throw new HttpError(404, "El mensaje no existe.", "message_not_found");
  assertAccess(row.conversation_type, row.conversation_id, userId);

  const value = emoji.trim();
  if (!value || [...value].length > 16) {
    throw new HttpError(400, "Reacción no válida.", "invalid_reaction");
  }

  const existing = db
    .prepare("SELECT 1 FROM reactions WHERE message_id = ? AND user_id = ? AND emoji = ?")
    .get(messageId, userId, value);

  let active: boolean;
  if (existing) {
    db.prepare(
      "DELETE FROM reactions WHERE message_id = ? AND user_id = ? AND emoji = ?",
    ).run(messageId, userId, value);
    active = false;
  } else {
    db.prepare(
      "INSERT INTO reactions (message_id, user_id, emoji, created_at) VALUES (?, ?, ?, ?)",
    ).run(messageId, userId, value, new Date().toISOString());
    active = true;
  }

  return { active, reactions: getReactions(messageId), message: row };
}

export function markRead(
  type: ConversationType,
  conversationId: string,
  userId: string,
  seq: number,
): number {
  assertAccess(type, conversationId, userId);
  if (!Number.isFinite(seq) || seq < 0) return 0;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO reads (user_id, conversation_type, conversation_id, last_read_seq, updated_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (user_id, conversation_type, conversation_id)
     DO UPDATE SET last_read_seq = MAX(last_read_seq, excluded.last_read_seq),
                   updated_at = excluded.updated_at`,
  ).run(userId, type, conversationId, Math.floor(seq), now);
  return getUnreadCount(type, conversationId, userId);
}

export function searchMessages(
  type: ConversationType,
  conversationId: string,
  userId: string,
  query: string,
): PublicMessage[] {
  assertAccess(type, conversationId, userId);
  const term = query.trim();
  if (term.length < 2) return [];
  const escaped = term.replace(/[\\%_]/g, (char) => `\\${char}`);
  const rows = db
    .prepare(
      `SELECT * FROM messages
       WHERE conversation_type = ? AND conversation_id = ? AND content LIKE ? ESCAPE '\\'
       ORDER BY seq DESC LIMIT 30`,
    )
    .all(type, conversationId, `%${escaped}%`) as unknown as MessageRow[];
  return hydrateMessages(rows);
}

export function getMessageConversation(messageId: string) {
  return db
    .prepare(
      "SELECT conversation_type AS type, conversation_id AS conversationId, author_id AS authorId FROM messages WHERE id = ?",
    )
    .get(messageId) as
    | { type: ConversationType; conversationId: string; authorId: string }
    | undefined;
}

export function getUploadForMessage(uploadId: string): UploadRow | null {
  const row = db.prepare("SELECT * FROM uploads WHERE id = ?").get(uploadId) as
    | UploadRow
    | undefined;
  return row ?? null;
}

export function conversationMembers(type: ConversationType, conversationId: string): string[] {
  return getConversationUserIds(type, conversationId);
}
