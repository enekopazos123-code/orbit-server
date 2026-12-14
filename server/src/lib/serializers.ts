import { db } from "../db.js";
import type { MessageRow, UserRow, UploadRow, PublicUser } from "./models.js";
import { toPublicUpload, toPublicUser } from "./models.js";
import type { ConversationType } from "./permissions.js";

export interface PublicReaction {
  emoji: string;
  users: string[];
}

export interface PublicMessage {
  id: string;
  seq: number;
  conversationType: ConversationType;
  conversationId: string;
  content: string;
  createdAt: string;
  editedAt: string | null;
  author: PublicUser;
  attachment: ReturnType<typeof toPublicUpload> | null;
  reactions: PublicReaction[];
  replyTo: {
    id: string;
    content: string;
    author: { id: string; displayName: string; username: string };
  } | null;
}

function placeholders(count: number): string {
  return new Array(count).fill("?").join(",");
}

export function hydrateMessages(rows: MessageRow[]): PublicMessage[] {
  if (rows.length === 0) return [];

  const authorIds = [...new Set(rows.map((row) => row.author_id))];
  const uploadIds = [...new Set(rows.map((row) => row.upload_id).filter(Boolean))] as string[];
  const replyIds = [...new Set(rows.map((row) => row.reply_to_id).filter(Boolean))] as string[];
  const messageIds = rows.map((row) => row.id);

  const authors = new Map<string, UserRow>();
  for (const author of db
    .prepare(`SELECT * FROM users WHERE id IN (${placeholders(authorIds.length)})`)
    .all(...authorIds) as unknown as UserRow[]) {
    authors.set(author.id, author);
  }

  const uploads = new Map<string, UploadRow>();
  if (uploadIds.length > 0) {
    for (const upload of db
      .prepare(`SELECT * FROM uploads WHERE id IN (${placeholders(uploadIds.length)})`)
      .all(...uploadIds) as unknown as UploadRow[]) {
      uploads.set(upload.id, upload);
    }
  }

  const replies = new Map<string, MessageRow>();
  if (replyIds.length > 0) {
    for (const reply of db
      .prepare(`SELECT * FROM messages WHERE id IN (${placeholders(replyIds.length)})`)
      .all(...replyIds) as unknown as MessageRow[]) {
      replies.set(reply.id, reply);
    }
  }

  const replyAuthorIds = [...new Set([...replies.values()].map((row) => row.author_id))].filter(
    (id) => !authors.has(id),
  );
  if (replyAuthorIds.length > 0) {
    for (const author of db
      .prepare(`SELECT * FROM users WHERE id IN (${placeholders(replyAuthorIds.length)})`)
      .all(...replyAuthorIds) as unknown as UserRow[]) {
      authors.set(author.id, author);
    }
  }

  const reactions = new Map<string, PublicReaction[]>();
  for (const reaction of db
    .prepare(
      `SELECT message_id, emoji, user_id FROM reactions
       WHERE message_id IN (${placeholders(messageIds.length)})
       ORDER BY created_at ASC`,
    )
    .all(...messageIds) as unknown as Array<{
    message_id: string;
    emoji: string;
    user_id: string;
  }>) {
    const list = reactions.get(reaction.message_id) ?? [];
    let group = list.find((item) => item.emoji === reaction.emoji);
    if (!group) {
      group = { emoji: reaction.emoji, users: [] };
      list.push(group);
    }
    group.users.push(reaction.user_id);
    reactions.set(reaction.message_id, list);
  }

  return rows.map((row) => {
    const author = authors.get(row.author_id);
    const reply = row.reply_to_id ? replies.get(row.reply_to_id) : undefined;
    const replyAuthor = reply ? authors.get(reply.author_id) : undefined;
    return {
      id: row.id,
      seq: row.seq,
      conversationType: row.conversation_type,
      conversationId: row.conversation_id,
      content: row.content,
      createdAt: row.created_at,
      editedAt: row.edited_at,
      author: author
        ? toPublicUser(author)
        : {
            id: "unknown",
            username: "desconocido",
            displayName: "Usuario desconocido",
            avatarUrl: null,
            bio: "",
            customStatus: "",
            preferredStatus: "offline" as never,
            isBot: false,
            createdAt: row.created_at,
            lastSeenAt: null,
          },
      attachment: row.upload_id && uploads.has(row.upload_id)
        ? toPublicUpload(uploads.get(row.upload_id)!)
        : null,
      reactions: reactions.get(row.id) ?? [],
      replyTo:
        reply && replyAuthor
          ? {
              id: reply.id,
              content: reply.content,
              author: {
                id: replyAuthor.id,
                displayName: replyAuthor.display_name,
                username: replyAuthor.username,
              },
            }
          : null,
    };
  });
}

export function getMessageById(messageId: string): PublicMessage | null {
  const row = db.prepare("SELECT * FROM messages WHERE id = ?").get(messageId) as
    | MessageRow
    | undefined;
  if (!row) return null;
  return hydrateMessages([row])[0] ?? null;
}

export function getUnreadCount(
  type: ConversationType,
  conversationId: string,
  userId: string,
): number {
  const read = db
    .prepare(
      `SELECT last_read_seq FROM reads
       WHERE user_id = ? AND conversation_type = ? AND conversation_id = ?`,
    )
    .get(userId, type, conversationId) as { last_read_seq: number } | undefined;
  const lastRead = read?.last_read_seq ?? 0;
  const row = db
    .prepare(
      `SELECT COUNT(*) AS count FROM messages
       WHERE conversation_type = ? AND conversation_id = ?
         AND seq > ? AND author_id != ?`,
    )
    .get(type, conversationId, lastRead, userId) as { count: number };
  return row.count;
}

export function getUserById(userId: string): PublicUser | null {
  const row = db.prepare("SELECT * FROM users WHERE id = ?").get(userId) as UserRow | undefined;
  return row ? toPublicUser(row) : null;
}
