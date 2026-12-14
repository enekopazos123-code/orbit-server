import { Router } from "express";
import { z } from "zod";
import { db } from "../db.js";
import { asyncHandler, HttpError, requireAuth, validate } from "../lib/http.js";
import { toPublicUser, type UserRow } from "../lib/models.js";

export const usersRouter = Router();

usersRouter.use(requireAuth);

const updateSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(1, "El nombre visible no puede estar vacío.")
    .max(40, "El nombre visible no puede superar los 40 caracteres.")
    .optional(),
  bio: z.string().trim().max(200, "La biografía no puede superar los 200 caracteres.").optional(),
  customStatus: z
    .string()
    .trim()
    .max(80, "El estado personalizado no puede superar los 80 caracteres.")
    .optional(),
  preferredStatus: z.enum(["online", "idle", "dnd"]).optional(),
  avatarUrl: z
    .string()
    .trim()
    .max(500)
    .refine(
      (value) => value === "" || value.startsWith("/uploads/"),
      "La imagen de perfil no es válida.",
    )
    .nullable()
    .optional(),
});

usersRouter.patch(
  "/me",
  asyncHandler(async (req, res) => {
    const input = validate(updateSchema, req.body);
    const current = req.user!;

    const displayName = input.displayName ?? current.display_name;
    const bio = input.bio ?? current.bio;
    const customStatus = input.customStatus ?? current.custom_status;
    const preferredStatus = input.preferredStatus ?? current.preferred_status;
    const avatarUrl =
      input.avatarUrl === undefined ? current.avatar_url : input.avatarUrl || null;

    db.prepare(
      `UPDATE users SET display_name = ?, bio = ?, custom_status = ?,
        preferred_status = ?, avatar_url = ? WHERE id = ?`,
    ).run(displayName, bio, customStatus, preferredStatus, avatarUrl, current.id);

    const updated = db
      .prepare("SELECT * FROM users WHERE id = ?")
      .get(current.id) as unknown as UserRow;
    const publicUser = toPublicUser(updated);

    const io = req.app.get("io");
    io?.emit("user:updated", publicUser);
    io?.emit("presence:update", {
      userId: current.id,
      online: true,
      preferredStatus: updated.preferred_status,
      customStatus: updated.custom_status,
    });

    res.json({ user: publicUser });
  }),
);

usersRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const raw = typeof req.query.q === "string" ? req.query.q.trim().toLowerCase() : "";
    if (raw.length < 2) {
      res.json({ users: [] });
      return;
    }

    const escaped = raw.replace(/[\\%_]/g, (char) => `\\${char}`);
    const users = db
      .prepare(
        `SELECT * FROM users
         WHERE is_bot = 0 AND id != ?
           AND (LOWER(username) LIKE ? ESCAPE '\\' OR LOWER(display_name) LIKE ? ESCAPE '\\')
         ORDER BY display_name ASC LIMIT 12`,
      )
      .all(req.user!.id, `%${escaped}%`, `%${escaped}%`) as unknown as UserRow[];

    res.json({ users: users.map(toPublicUser) });
  }),
);

usersRouter.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const user = db.prepare("SELECT * FROM users WHERE id = ?").get(req.params.id) as
      | UserRow
      | undefined;
    if (!user) throw new HttpError(404, "Usuario no encontrado.", "user_not_found");
    res.json({ user: toPublicUser(user) });
  }),
);
