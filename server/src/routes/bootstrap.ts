import { Router } from "express";
import { asyncHandler, requireAuth } from "../lib/http.js";
import { listServerSummaries } from "../lib/servers.js";
import { listDmsForUser } from "../lib/dms.js";
import { toPublicUser } from "../lib/models.js";
import { onlineUserIds } from "../realtime/presence.js";
import { getVoiceSnapshot } from "../realtime/calls.js";
import { env } from "../env.js";

export const bootstrapRouter = Router();

bootstrapRouter.get(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    const servers = listServerSummaries(req.user!.id);
    const voice = servers.flatMap((server) => {
      const channels = getVoiceSnapshot(server.id);
      return channels.map((channel) => ({
        serverId: server.id,
        channelId: channel.channelId,
        participants: channel.participants,
      }));
    });

    res.json({
      user: toPublicUser(req.user!),
      servers,
      dms: listDmsForUser(req.user!.id),
      online: onlineUserIds(),
      voice,
      config: {
        maxUploadMb: env.maxUploadMb,
        iceServers: env.iceServers,
        version: env.version,
      },
    });
  }),
);
