import { Router } from "express";
import { z } from "zod";
import type { Server } from "socket.io";
import { db } from "../db.js";
import { asyncHandler, HttpError, requireAuth, validate } from "../lib/http.js";
import { createDmThread, getDmSummary, listDmsForUser } from "../lib/dms.js";
import type { UserRow } from "../lib/models.js";
import { emitToUsers } from "../realtime/emitters.js";

export const dmsRouter = Router();

dmsRouter.use(requireAuth);

const createDmSchema = z.object({
  userId: z.string().min(1, "Selecciona una persona."),
});

dmsRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    res.json({ dms: listDmsForUser(req.user!.id) });
  }),
);

dmsRouter.post(
  "/",
  asyncHandler(async (req, res) => {
    const input = validate(createDmSchema, req.body);
    if (input.userId === req.user!.id) {
      throw new HttpError(400, "No puedes abrir un MD contigo mismo.", "invalid_target");
    }

    const target = db.prepare("SELECT * FROM users WHERE id = ?").get(input.userId) as
      | UserRow
      | undefined;
    if (!target) throw new HttpError(404, "Usuario no encontrado.", "user_not_found");

    const existingThread = db
      .prepare("SELECT id FROM dm_threads WHERE pair_key = ?")
      .get([req.user!.id, target.id].sort().join(":")) as { id: string } | undefined;

    const threadId = createDmThread(req.user!.id, target.id);
    const dm = getDmSummary(threadId, req.user!.id);
    if (!dm) throw new HttpError(500, "No se pudo crear la conversación.", "dm_error");

    if (!existingThread) {
      const io = req.app.get("io") as Server | undefined;
      const otherSummary = getDmSummary(threadId, target.id);
      if (io && otherSummary) {
        emitToUsers(io, [target.id], "dm:created", { dm: otherSummary });
      }
    }

    res.status(existingThread ? 200 : 201).json({ dm });
  }),
);

dmsRouter.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const dm = getDmSummary(req.params.id, req.user!.id);
    if (!dm) throw new HttpError(404, "Conversación no encontrada.", "dm_not_found");
    res.json({ dm });
  }),
);
