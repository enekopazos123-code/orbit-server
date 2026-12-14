import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import type { Server } from "socket.io";
import { asyncHandler, HttpError, requireAuth, validate } from "../lib/http.js";
import {
  createMessage,
  listMessages,
  markRead,
  searchMessages,
} from "../lib/messages.js";
import type { ConversationType } from "../lib/permissions.js";
import { emitToConversation } from "../realtime/emitters.js";

export const messagesRouter = Router();

messagesRouter.use(requireAuth);

const messageLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  keyGenerator: (req) => req.user!.id,
  handler: (_req, res) => {
    res.status(429).json({
      error: "Vas demasiado rápido. Espera un momento.",
      code: "rate_limited",
    });
  },
});

const sendSchema = z.object({
  content: z.string().max(4000, "El mensaje es demasiado largo.").optional().default(""),
  uploadId: z.string().max(80).nullable().optional(),
  replyToId: z.string().max(80).nullable().optional(),
});

function parseType(value: string): ConversationType {
  if (value !== "channel" && value !== "dm") {
    throw new HttpError(400, "Tipo de conversación no válido.", "invalid_conversation_type");
  }
  return value;
}

messagesRouter.get(
  "/:type/:id/messages",
  asyncHandler(async (req, res) => {
    const type = parseType(req.params.type);
    const before = Number.parseInt(String(req.query.before ?? ""), 10);
    const limit = Number.parseInt(String(req.query.limit ?? ""), 10);
    const result = listMessages(
      type,
      req.params.id,
      req.user!.id,
      Number.isFinite(before) ? before : undefined,
      Number.isFinite(limit) ? limit : 50,
    );
    res.json(result);
  }),
);

messagesRouter.post(
  "/:type/:id/messages",
  messageLimiter,
  asyncHandler(async (req, res) => {
    const type = parseType(req.params.type);
    const input = validate(sendSchema, req.body);
    const message = createMessage({
      type,
      conversationId: req.params.id,
      userId: req.user!.id,
      content: input.content,
      uploadId: input.uploadId,
      replyToId: input.replyToId,
    });

    const io = req.app.get("io") as Server | undefined;
    io && emitToConversation(io, type, req.params.id, "message:new", message);

    res.status(201).json({ message });
  }),
);

messagesRouter.get(
  "/:type/:id/search",
  asyncHandler(async (req, res) => {
    const type = parseType(req.params.type);
    const query = String(req.query.q ?? "");
    res.json({
      messages: searchMessages(type, req.params.id, req.user!.id, query),
    });
  }),
);

messagesRouter.post(
  "/:type/:id/read",
  asyncHandler(async (req, res) => {
    const type = parseType(req.params.type);
    const seq = Number(req.body?.seq);
    if (!Number.isFinite(seq)) {
      throw new HttpError(400, "Secuencia no válida.", "invalid_seq");
    }
    const unread = markRead(type, req.params.id, req.user!.id, Number(seq));
    res.json({ unread });
  }),
);
