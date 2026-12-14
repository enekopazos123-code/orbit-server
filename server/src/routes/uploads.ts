import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { Router } from "express";
import multer from "multer";
import { env } from "../env.js";
import { db } from "../db.js";
import { asyncHandler, HttpError, requireAuth } from "../lib/http.js";
import { makeId } from "../lib/ids.js";
import type { UploadRow } from "../lib/models.js";
import { toPublicUpload } from "../lib/models.js";

export const uploadsRouter = Router();

const memoryStorage = multer.memoryStorage();

const allowedMime = new Set([
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "application/pdf",
  "application/zip",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "text/plain",
  "text/markdown",
  "text/csv",
]);

const upload = multer({
  storage: memoryStorage,
  limits: {
    fileSize: env.maxUploadBytes,
    files: 1,
  },
  fileFilter: (_req, file, callback) => {
    if (!allowedMime.has(file.mimetype)) {
      callback(new HttpError(415, "Ese tipo de archivo no está permitido.", "unsupported_file"));
      return;
    }
    callback(null, true);
  },
});

function hasBytes(buffer: Buffer, bytes: number[], offset = 0): boolean {
  if (buffer.length < offset + bytes.length) return false;
  return bytes.every((byte, index) => buffer[offset + index] === byte);
}

interface DetectedFile {
  mime: string;
  kind: "image" | "file";
  extension: string;
}

function detectFile(buffer: Buffer, originalName: string, declaredMime: string): DetectedFile | null {
  const lower = originalName.toLowerCase();
  const extension = path.extname(lower).slice(1);

  if (hasBytes(buffer, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return { mime: "image/png", kind: "image", extension: "png" };
  }
  if (hasBytes(buffer, [0xff, 0xd8, 0xff])) {
    return { mime: "image/jpeg", kind: "image", extension: "jpg" };
  }
  if (buffer.subarray(0, 6).toString("ascii") === "GIF87a" || buffer.subarray(0, 6).toString("ascii") === "GIF89a") {
    return { mime: "image/gif", kind: "image", extension: "gif" };
  }
  if (
    hasBytes(buffer, [0x52, 0x49, 0x46, 0x46]) &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { mime: "image/webp", kind: "image", extension: "webp" };
  }
  if (buffer.subarray(0, 4).toString("ascii") === "%PDF") {
    return { mime: "application/pdf", kind: "file", extension: "pdf" };
  }
  if (hasBytes(buffer, [0x50, 0x4b, 0x03, 0x04])) {
    if (extension === "docx") {
      return {
        mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        kind: "file",
        extension: "docx",
      };
    }
    if (extension === "xlsx") {
      return {
        mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        kind: "file",
        extension: "xlsx",
      };
    }
    if (extension === "pptx") {
      return {
        mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        kind: "file",
        extension: "pptx",
      };
    }
    return { mime: "application/zip", kind: "file", extension: "zip" };
  }

  const isTextMime = declaredMime.startsWith("text/");
  const allowedTextExtensions = new Set(["txt", "md", "csv", "json", "log"]);
  if (isTextMime && allowedTextExtensions.has(extension) && !buffer.includes(0)) {
    const mime =
      extension === "md"
        ? "text/markdown"
        : extension === "csv"
          ? "text/csv"
          : "text/plain";
    return { mime, kind: "file", extension };
  }

  return null;
}

function cleanName(original: string): string {
  const base = path.basename(original).replace(/[\u0000-\u001f\u007f]/g, "").trim();
  return (base || "archivo").slice(0, 120);
}

uploadsRouter.post(
  "/",
  requireAuth,
  upload.single("file"),
  asyncHandler(async (req, res) => {
    if (!req.file) {
      throw new HttpError(400, "No has adjuntado ningún archivo.", "missing_file");
    }

    const detected = detectFile(req.file.buffer, req.file.originalname, req.file.mimetype);
    if (!detected) {
      throw new HttpError(
        415,
        "El contenido del archivo no coincide con un formato permitido.",
        "invalid_file",
      );
    }

    const filename = `${randomUUID()}.${detected.extension}`;
    const target = path.join(env.uploadDir, filename);
    fs.writeFileSync(target, req.file.buffer, { flag: "wx" });

    const id = makeId("upl");
    const now = new Date().toISOString();
    const name = cleanName(req.file.originalname);
    const url = `/uploads/${filename}`;

    db.prepare(
      `INSERT INTO uploads (id, user_id, url, name, mime, size, kind, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      req.user!.id,
      url,
      name,
      detected.mime,
      req.file.size,
      detected.kind,
      now,
    );

    const row = db
      .prepare("SELECT * FROM uploads WHERE id = ?")
      .get(id) as unknown as UploadRow;
    res.status(201).json({ upload: toPublicUpload(row) });
  }),
);
