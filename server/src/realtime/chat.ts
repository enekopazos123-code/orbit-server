import type { Server, Socket } from "socket.io";
import { z } from "zod";
import { db } from "../db.js";
import type { UserRow } from "../lib/models.js";
import { toPublicUser } from "../lib/models.js";
import {
  createMessage,
  deleteMessage,
  editMessage,
  markRead,
  toggleReaction,
} from "../lib/messages.js";
import { getConversationAccess, getServerAccess } from "../lib/permissions.js";
import { emitToConversation, emitToUsers } from "./emitters.js";
import { userRoom } from "./rooms.js";
import { getVoiceSnapshot } from "./calls.js";

const messageWindows = new Map<string, number[]>();
const MAX_MESSAGES_PER_WINDOW = 8;
const MESSAGE_WINDOW_MS = 5_000;

function allowMessage(socketId: string): boolean {
  const now = Date.now();
  const window = (messageWindows.get(socketId) ?? []).filter(
    (timestamp) => now - timestamp < MESSAGE_WINDOW_MS,
  );
  if (window.length >= MAX_MESSAGES_PER_WINDOW) {
    messageWindows.set(socketId, window);
    return false;
  }
  window.push(now);
  messageWindows.set(socketId, window);
  return true;
}

const conversationSchema = z.object({
  type: z.enum(["channel", "dm"]),
  conversationId: z.string().min(1).max(80),
});

const sendSchema = conversationSchema.extend({
  content: z.string().max(4000).optional().default(""),
  uploadId: z.string().max(80).nullable().optional(),
  replyToId: z.string().max(80).nullable().optional(),
});

const editSchema = z.object({
  messageId: z.string().min(1).max(80),
  content: z.string().max(4000),
});

const deleteSchema = z.object({
  messageId: z.string().min(1).max(80),
});

const reactionSchema = z.object({
  messageId: z.string().min(1).max(80),
  emoji: z.string().min(1).max(32),
});

const typingSchema = conversationSchema.extend({
  active: z.boolean(),
});

const readSchema = conversationSchema.extend({
  seq: z.number().int().nonnegative(),
});

const presenceSchema = z.object({
  preferredStatus: z.enum(["online", "idle", "dnd"]),
  customStatus: z.string().trim().max(80).optional().default(""),
});

const serverJoinSchema = z.object({
  serverId: z.string().min(1).max(80),
});

function parseOrError<S extends z.ZodTypeAny>(
  schema: S,
  value: unknown,
): z.infer<S> | null {
  const result = schema.safeParse(value);
  return result.success ? result.data : null;
}

function ack(handler: unknown, payload: unknown): void {
  if (typeof handler === "function") handler(payload);
}

export function registerChatHandlers(io: Server, socket: Socket): void {
  const user = socket.data.user as UserRow;

  socket.on("message:send", (payload: unknown, callback?: (response: unknown) => void) => {
    try {
      const input = parseOrError(sendSchema, payload);
      if (!input) {
        ack(callback, { ok: false, error: "Mensaje no válido." });
        return;
      }
      if (!allowMessage(socket.id)) {
        ack(callback, {
          ok: false,
          error: "Vas demasiado rápido. Espera unos segundos.",
        });
        return;
      }

      const message = createMessage({
        type: input.type,
        conversationId: input.conversationId,
        userId: user.id,
        content: input.content,
        uploadId: input.uploadId,
        replyToId: input.replyToId,
      });

      emitToConversation(io, input.type, input.conversationId, "message:new", message);
      ack(callback, { ok: true, message });
    } catch (error) {
      const message = error instanceof Error ? error.message : "No se pudo enviar el mensaje.";
      ack(callback, { ok: false, error: message });
    }
  });

  socket.on("message:edit", (payload: unknown, callback?: (response: unknown) => void) => {
    try {
      const input = parseOrError(editSchema, payload);
      if (!input) {
        ack(callback, { ok: false, error: "Mensaje no válido." });
        return;
      }
      const message = editMessage(input.messageId, user.id, input.content);
      emitToConversation(
        io,
        message.conversationType,
        message.conversationId,
        "message:updated",
        message,
      );
      ack(callback, { ok: true, message });
    } catch (error) {
      ack(callback, {
        ok: false,
        error: error instanceof Error ? error.message : "No se pudo editar el mensaje.",
      });
    }
  });

  socket.on("message:delete", (payload: unknown, callback?: (response: unknown) => void) => {
    try {
      const input = parseOrError(deleteSchema, payload);
      if (!input) {
        ack(callback, { ok: false, error: "Mensaje no válido." });
        return;
      }
      const conversation = deleteMessage(input.messageId, user.id);
      emitToConversation(
        io,
        conversation.conversationType,
        conversation.conversationId,
        "message:deleted",
        {
          messageId: input.messageId,
          conversationType: conversation.conversationType,
          conversationId: conversation.conversationId,
        },
      );
      ack(callback, { ok: true });
    } catch (error) {
      ack(callback, {
        ok: false,
        error: error instanceof Error ? error.message : "No se pudo eliminar el mensaje.",
      });
    }
  });

  socket.on("reaction:toggle", (payload: unknown, callback?: (response: unknown) => void) => {
    try {
      const input = parseOrError(reactionSchema, payload);
      if (!input) {
        ack(callback, { ok: false, error: "Reacción no válida." });
        return;
      }
      const result = toggleReaction(input.messageId, user.id, input.emoji);
      const conversation = {
        type: result.message.conversation_type,
        id: result.message.conversation_id,
      };
      emitToConversation(io, conversation.type, conversation.id, "message:reactions", {
        messageId: input.messageId,
        conversationType: conversation.type,
        conversationId: conversation.id,
        reactions: result.reactions,
        active: result.active,
        userId: user.id,
        emoji: input.emoji,
      });
      ack(callback, { ok: true, active: result.active });
    } catch (error) {
      ack(callback, {
        ok: false,
        error: error instanceof Error ? error.message : "No se pudo reaccionar.",
      });
    }
  });

  socket.on("typing", (payload: unknown) => {
    try {
      const input = parseOrError(typingSchema, payload);
      if (!input) return;
      if (!getConversationAccess(input.type, input.conversationId, user.id)) return;
      emitToConversation(io, input.type, input.conversationId, "typing:update", {
        type: input.type,
        conversationId: input.conversationId,
        user: {
          id: user.id,
          displayName: user.display_name,
          username: user.username,
        },
        active: input.active,
      });
    } catch {
      // La escritura es efímera: ignoramos errores.
    }
  });

  socket.on(
    "conversation:read",
    (payload: unknown, callback?: (response: unknown) => void) => {
      try {
        const input = parseOrError(readSchema, payload);
        if (!input) {
          ack(callback, { ok: false, error: "Solicitud no válida." });
          return;
        }
        const unread = markRead(input.type, input.conversationId, user.id, input.seq);
        io.to(userRoom(user.id)).emit("read:update", {
          type: input.type,
          conversationId: input.conversationId,
          seq: input.seq,
          unread,
        });
        ack(callback, { ok: true, unread });
      } catch (error) {
        ack(callback, {
          ok: false,
          error: error instanceof Error ? error.message : "No se pudo actualizar la lectura.",
        });
      }
    },
  );

  socket.on("presence:set", (payload: unknown, callback?: (response: unknown) => void) => {
    try {
      const input = parseOrError(presenceSchema, payload);
      if (!input) {
        ack(callback, { ok: false, error: "Estado no válido." });
        return;
      }
      db.prepare(
        "UPDATE users SET preferred_status = ?, custom_status = ? WHERE id = ?",
      ).run(input.preferredStatus, input.customStatus, user.id);

      const userPayload = {
        ...toPublicUser(user),
        preferredStatus: input.preferredStatus,
        customStatus: input.customStatus,
      };
      io.emit("presence:update", {
        userId: user.id,
        online: true,
        preferredStatus: input.preferredStatus,
        customStatus: input.customStatus,
      });
      ack(callback, { ok: true, user: userPayload });
    } catch (error) {
      ack(callback, {
        ok: false,
        error: error instanceof Error ? error.message : "No se pudo cambiar el estado.",
      });
    }
  });

  socket.on("server:join", (payload: unknown, callback?: (response: unknown) => void) => {
    try {
      const input = parseOrError(serverJoinSchema, payload);
      if (!input) {
        ack(callback, { ok: false, error: "Servidor no válido." });
        return;
      }
      const access = getServerAccess(input.serverId, user.id);
      if (!access) {
        ack(callback, { ok: false, error: "No perteneces a este servidor." });
        return;
      }
      socket.join(`server:${input.serverId}`);
      ack(callback, {
        ok: true,
        voice: getVoiceSnapshot(input.serverId),
      });
    } catch (error) {
      ack(callback, {
        ok: false,
        error: error instanceof Error ? error.message : "No se pudo unir al servidor.",
      });
    }
  });

  socket.on("conversation:join", (payload: unknown, callback?: (response: unknown) => void) => {
    try {
      const input = parseOrError(conversationSchema, payload);
      if (!input) {
        ack(callback, { ok: false, error: "Conversación no válida." });
        return;
      }
      const access = getConversationAccess(input.type, input.conversationId, user.id);
      if (!access) {
        ack(callback, { ok: false, error: "No tienes acceso." });
        return;
      }
      ack(callback, { ok: true });
    } catch (error) {
      ack(callback, {
        ok: false,
        error: error instanceof Error ? error.message : "Conversación no válida.",
      });
    }
  });

  socket.on("disconnect", () => {
    messageWindows.delete(socket.id);
  });
}
