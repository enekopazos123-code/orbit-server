import type { NextFunction, Request, Response } from "express";
import type { ZodSchema } from "zod";
import { verifyAccessToken } from "./tokens.js";
import { db } from "../db.js";
import type { UserRow } from "./models.js";

export class HttpError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, message: string, code = "error", details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>,
) {
  return (req: Request, res: Response, next: NextFunction) => {
    fn(req, res, next).catch(next);
  };
}

export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    next(new HttpError(401, "Necesitas iniciar sesión.", "unauthorized"));
    return;
  }

  const token = header.slice(7).trim();
  const payload = verifyAccessToken(token);
  if (!payload) {
    next(new HttpError(401, "Tu sesión ha caducado. Vuelve a iniciar sesión.", "session_expired"));
    return;
  }

  const user = db.prepare("SELECT * FROM users WHERE id = ?").get(payload.sub) as
    | UserRow
    | undefined;

  if (!user) {
    next(new HttpError(401, "La cuenta ya no existe.", "account_missing"));
    return;
  }

  req.user = user;
  next();
}

export function validate<T>(schema: ZodSchema<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    const first = result.error.issues[0];
    throw new HttpError(400, first?.message ?? "Datos no válidos.", "validation_error", {
      field: first?.path?.join("."),
    });
  }
  return result.data;
}

export function notFoundHandler(_req: Request, res: Response): void {
  res.status(404).json({ error: "Recurso no encontrado.", code: "not_found" });
}

export function errorHandler(
  error: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (error instanceof HttpError) {
    res.status(error.status).json({
      error: error.message,
      code: error.code,
      details: error.details,
    });
    return;
  }

  if (error instanceof Error) {
    const maybeMulter = error as Error & { code?: string };
    if (maybeMulter.code === "LIMIT_FILE_SIZE") {
      res.status(413).json({
        error: "El archivo es demasiado grande.",
        code: "file_too_large",
      });
      return;
    }
    console.error("[orbit] Error no controlado:", error);
  }

  res.status(500).json({
    error: "Algo ha fallado en el servidor. Inténtalo de nuevo.",
    code: "internal_error",
  });
}
