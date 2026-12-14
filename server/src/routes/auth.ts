import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { db } from "../db.js";
import { asyncHandler, HttpError, requireAuth, validate } from "../lib/http.js";
import { hashPassword, verifyPassword } from "../lib/passwords.js";
import { signAccessToken } from "../lib/tokens.js";
import { toPublicUser } from "../lib/models.js";
import type { UserRow } from "../lib/models.js";
import { makeId } from "../lib/ids.js";
import { createUserWorkspace, joinCommunity } from "../lib/workspaces.js";

export const authRouter = Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  handler: (_req, res) => {
    res.status(429).json({
      error: "Demasiados intentos. Espera unos minutos antes de volver a probar.",
      code: "rate_limited",
    });
  },
});

const usernameSchema = z
  .string()
  .trim()
  .min(3, "El nombre de usuario debe tener al menos 3 caracteres.")
  .max(24, "El nombre de usuario no puede superar los 24 caracteres.")
  .regex(
    /^[a-zA-Z0-9_.]+$/,
    "Usa solo letras, números, puntos y guiones bajos en el nombre de usuario.",
  )
  .transform((value) => value.toLowerCase());

const registerSchema = z.object({
  email: z
    .string()
    .trim()
    .email("Introduce un correo electrónico válido.")
    .max(200)
    .transform((value) => value.toLowerCase()),
  username: usernameSchema,
  displayName: z
    .string()
    .trim()
    .min(1, "Escribe tu nombre visible.")
    .max(40, "El nombre visible no puede superar los 40 caracteres.")
    .optional(),
  password: z
    .string()
    .min(8, "La contraseña debe tener al menos 8 caracteres.")
    .max(128, "La contraseña es demasiado larga."),
});

const loginSchema = z.object({
  identifier: z.string().trim().min(1, "Escribe tu correo o nombre de usuario."),
  password: z.string().min(1, "Escribe tu contraseña."),
});

authRouter.post(
  "/register",
  authLimiter,
  asyncHandler(async (req, res) => {
    const input = validate(registerSchema, req.body);

    const existingEmail = db
      .prepare("SELECT id FROM users WHERE email = ?")
      .get(input.email);
    if (existingEmail) {
      throw new HttpError(409, "Ya existe una cuenta con ese correo.", "email_taken", {
        field: "email",
      });
    }

    const existingUsername = db
      .prepare("SELECT id FROM users WHERE username = ?")
      .get(input.username);
    if (existingUsername) {
      throw new HttpError(409, "Ese nombre de usuario ya está en uso.", "username_taken", {
        field: "username",
      });
    }

    const id = makeId("usr");
    const now = new Date().toISOString();
    const displayName = input.displayName || input.username;
    const passwordHash = await hashPassword(input.password);

    db.prepare(
      `INSERT INTO users
        (id, email, username, display_name, password_hash, avatar_url, bio, custom_status,
         preferred_status, is_bot, created_at, last_seen_at)
       VALUES (?, ?, ?, ?, ?, NULL, '', '', 'online', 0, ?, ?)`,
    ).run(id, input.email, input.username, displayName, passwordHash, now, now);

    joinCommunity(id);
    createUserWorkspace(id, displayName, input.username);

    const user = db
      .prepare("SELECT * FROM users WHERE id = ?")
      .get(id) as unknown as UserRow;
    res.status(201).json({
      token: signAccessToken(id),
      user: toPublicUser(user),
    });
  }),
);

authRouter.post(
  "/login",
  authLimiter,
  asyncHandler(async (req, res) => {
    const input = validate(loginSchema, req.body);
    const identifier = input.identifier.toLowerCase();

    const user = db
      .prepare("SELECT * FROM users WHERE email = ? OR username = ? LIMIT 1")
      .get(identifier, identifier) as UserRow | undefined;

    if (!user || !user.password_hash || user.is_bot) {
      throw new HttpError(401, "Credenciales incorrectas.", "invalid_credentials");
    }

    const valid = await verifyPassword(input.password, user.password_hash);
    if (!valid) {
      throw new HttpError(401, "Credenciales incorrectas.", "invalid_credentials");
    }

    db.prepare("UPDATE users SET last_seen_at = ? WHERE id = ?").run(
      new Date().toISOString(),
      user.id,
    );

    res.json({
      token: signAccessToken(user.id),
      user: toPublicUser(user),
    });
  }),
);

authRouter.get(
  "/me",
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json({ user: toPublicUser(req.user!) });
  }),
);
