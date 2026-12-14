import { Router } from "express";
import { z } from "zod";
import type { Server } from "socket.io";
import { db } from "../db.js";
import { asyncHandler, HttpError, requireAuth, validate } from "../lib/http.js";
import { makeId, makeInviteCode } from "../lib/ids.js";
import { getServerAccess, canManageServer } from "../lib/permissions.js";
import { getServerMembers, getServerSummary } from "../lib/servers.js";
import { createDefaultChannels } from "../lib/workspaces.js";
import { emitToServerMembers } from "../realtime/emitters.js";
import { getVoiceSnapshot } from "../realtime/calls.js";
import type { ChannelRow, ServerRow, UserRow } from "../lib/models.js";
import { toPublicChannel } from "../lib/models.js";
import { getDmSummary, createDmThread } from "../lib/dms.js";
import { emitToUsers } from "../realtime/emitters.js";

export const serversRouter = Router();

serversRouter.use(requireAuth);

const createServerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "El nombre del servidor debe tener al menos 2 caracteres.")
    .max(48, "El nombre del servidor no puede superar los 48 caracteres."),
});

const createChannelSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Escribe un nombre para el canal.")
    .max(32, "El nombre del canal no puede superar los 32 caracteres."),
  type: z.enum(["text", "voice"]),
  topic: z.string().trim().max(160, "El tema es demasiado largo.").optional(),
});

const joinSchema = z.object({
  code: z.string().trim().min(4, "Escribe un código de invitación.").max(24),
});

const updateServerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "El nombre debe tener al menos 2 caracteres.")
    .max(48, "El nombre no puede superar los 48 caracteres."),
});

function slugifyChannelName(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9_-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 32);
}

function uniqueInviteCode(): string {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const code = makeInviteCode();
    if (!db.prepare("SELECT 1 FROM servers WHERE invite_code = ?").get(code)) return code;
  }
  throw new Error("No se pudo generar un código de invitación.");
}

serversRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const rows = db
      .prepare("SELECT server_id FROM server_members WHERE user_id = ?")
      .all(req.user!.id) as Array<{ server_id: string }>;
    const servers = rows
      .map((row) => getServerSummary(row.server_id, req.user!.id))
      .filter(Boolean);
    res.json({ servers });
  }),
);

serversRouter.post(
  "/",
  asyncHandler(async (req, res) => {
    const input = validate(createServerSchema, req.body);
    const id = makeId("srv");
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO servers (id, name, icon_url, owner_id, invite_code, is_public, created_at)
       VALUES (?, ?, NULL, ?, ?, 0, ?)`,
    ).run(id, input.name, req.user!.id, uniqueInviteCode(), now);

    db.prepare(
      `INSERT INTO server_members (server_id, user_id, role, joined_at)
       VALUES (?, ?, 'owner', ?)`,
    ).run(id, req.user!.id, now);

    createDefaultChannels(id);

    const server = getServerSummary(id, req.user!.id);
    res.status(201).json({ server });
  }),
);

serversRouter.post(
  "/join",
  asyncHandler(async (req, res) => {
    const input = validate(joinSchema, req.body);
    const code = input.code.toUpperCase();
    const server = db
      .prepare("SELECT * FROM servers WHERE invite_code = ?")
      .get(code) as ServerRow | undefined;

    if (!server) {
      throw new HttpError(404, "Ese código de invitación no es válido.", "invalid_invite");
    }

    const existing = db
      .prepare("SELECT 1 FROM server_members WHERE server_id = ? AND user_id = ?")
      .get(server.id, req.user!.id);

    if (!existing) {
      const now = new Date().toISOString();
      db.prepare(
        `INSERT INTO server_members (server_id, user_id, role, joined_at)
         VALUES (?, ?, 'member', ?)`,
      ).run(server.id, req.user!.id, now);

      const io = req.app.get("io") as Server | undefined;
      if (io) {
        emitToServerMembers(io, server.id, "server:member-joined", {
          serverId: server.id,
          member: {
            user: {
              id: req.user!.id,
              username: req.user!.username,
              displayName: req.user!.display_name,
              avatarUrl: req.user!.avatar_url,
              bio: req.user!.bio,
              customStatus: req.user!.custom_status,
              preferredStatus: req.user!.preferred_status,
              isBot: false,
              createdAt: req.user!.created_at,
              lastSeenAt: req.user!.last_seen_at,
            },
            role: "member",
            joinedAt: now,
          },
        });
      }
    }

    res.json({ server: getServerSummary(server.id, req.user!.id) });
  }),
);

serversRouter.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const access = getServerAccess(req.params.id, req.user!.id);
    if (!access) throw new HttpError(403, "No perteneces a este servidor.", "forbidden");

    const summary = getServerSummary(req.params.id, req.user!.id);
    res.json({
      server: summary,
      members: getServerMembers(req.params.id),
      voice: getVoiceSnapshot(req.params.id),
    });
  }),
);

serversRouter.get(
  "/:id/members",
  asyncHandler(async (req, res) => {
    const access = getServerAccess(req.params.id, req.user!.id);
    if (!access) throw new HttpError(403, "No perteneces a este servidor.", "forbidden");
    res.json({ members: getServerMembers(req.params.id) });
  }),
);

serversRouter.patch(
  "/:id",
  asyncHandler(async (req, res) => {
    const access = getServerAccess(req.params.id, req.user!.id);
    if (!access) throw new HttpError(403, "No perteneces a este servidor.", "forbidden");
    if (!canManageServer(access.role)) {
      throw new HttpError(403, "No tienes permisos para editar este servidor.", "forbidden");
    }
    const input = validate(updateServerSchema, req.body);
    db.prepare("UPDATE servers SET name = ? WHERE id = ?").run(input.name, req.params.id);

    const io = req.app.get("io") as Server | undefined;
    if (io) {
      emitToServerMembers(io, req.params.id, "server:updated", {
        serverId: req.params.id,
        name: input.name,
      });
    }
    res.json({ server: getServerSummary(req.params.id, req.user!.id) });
  }),
);

serversRouter.post(
  "/:id/channels",
  asyncHandler(async (req, res) => {
    const access = getServerAccess(req.params.id, req.user!.id);
    if (!access) throw new HttpError(403, "No perteneces a este servidor.", "forbidden");
    if (!canManageServer(access.role)) {
      throw new HttpError(403, "No tienes permisos para crear canales.", "forbidden");
    }

    const input = validate(createChannelSchema, req.body);
    const name = slugifyChannelName(input.name);
    if (!name) {
      throw new HttpError(400, "Ese nombre de canal no es válido.", "invalid_channel_name");
    }

    const duplicate = db
      .prepare("SELECT 1 FROM channels WHERE server_id = ? AND name = ? AND type = ?")
      .get(req.params.id, name, input.type);
    if (duplicate) {
      throw new HttpError(409, "Ya existe un canal con ese nombre.", "channel_exists");
    }

    const positionRow = db
      .prepare("SELECT COALESCE(MAX(position), -1) + 1 AS next FROM channels WHERE server_id = ?")
      .get(req.params.id) as { next: number };
    const row: ChannelRow = {
      id: makeId("chn"),
      server_id: req.params.id,
      name,
      type: input.type,
      topic: input.topic ?? "",
      position: positionRow.next,
      created_at: new Date().toISOString(),
    };

    db.prepare(
      `INSERT INTO channels (id, server_id, name, type, topic, position, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      row.id,
      row.server_id,
      row.name,
      row.type,
      row.topic,
      row.position,
      row.created_at,
    );

    const io = req.app.get("io") as Server | undefined;
    if (io) {
      emitToServerMembers(io, req.params.id, "server:channel-created", {
        serverId: req.params.id,
        channel: toPublicChannel(row),
      });
    }

    res.status(201).json({ channel: toPublicChannel(row) });
  }),
);

serversRouter.get(
  "/:id/voice",
  asyncHandler(async (req, res) => {
    const access = getServerAccess(req.params.id, req.user!.id);
    if (!access) throw new HttpError(403, "No perteneces a este servidor.", "forbidden");
    res.json({ voice: getVoiceSnapshot(req.params.id) });
  }),
);

export const invitesRouter = Router();

invitesRouter.use(requireAuth);

invitesRouter.get(
  "/:code",
  asyncHandler(async (req, res) => {
    const code = req.params.code.toUpperCase();
    const row = db
      .prepare(
        `SELECT s.*,
           (SELECT COUNT(*) FROM server_members sm WHERE sm.server_id = s.id) AS member_count
         FROM servers s WHERE s.invite_code = ?`,
      )
      .get(code) as (ServerRow & { member_count: number }) | undefined;

    if (!row) throw new HttpError(404, "Invitación no encontrada.", "invalid_invite");

    res.json({
      invite: {
        code: row.invite_code,
        server: {
          id: row.id,
          name: row.name,
          iconUrl: row.icon_url,
          memberCount: row.member_count,
        },
      },
    });
  }),
);

// Utilidad para iniciar un MD desde el perfil de un miembro.
serversRouter.post(
  "/:id/members/:userId/dm",
  asyncHandler(async (req, res) => {
    const access = getServerAccess(req.params.id, req.user!.id);
    if (!access) throw new HttpError(403, "No perteneces a este servidor.", "forbidden");

    const target = db
      .prepare(
        `SELECT u.* FROM users u
         JOIN server_members sm ON sm.user_id = u.id
         WHERE u.id = ? AND sm.server_id = ?`,
      )
      .get(req.params.userId, req.params.id) as UserRow | undefined;
    if (!target) throw new HttpError(404, "Miembro no encontrado.", "member_not_found");
    if (target.id === req.user!.id) {
      throw new HttpError(400, "No puedes abrir un MD contigo mismo.", "invalid_target");
    }

    const threadId = createDmThread(req.user!.id, target.id);
    const summary = getDmSummary(threadId, req.user!.id);
    const otherSummary = getDmSummary(threadId, target.id);
    const io = req.app.get("io") as Server | undefined;
    if (io && otherSummary) {
      emitToUsers(io, [target.id], "dm:created", { dm: otherSummary });
    }

    res.status(201).json({ dm: summary });
  }),
);
