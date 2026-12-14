import "dotenv/config";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(here, "..");

function int(value: string | undefined, fallback: number, min: number, max: number): number {
  const parsed = Number.parseInt(value ?? "", 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

const maxUploadMb = int(process.env.MAX_UPLOAD_MB, 20, 1, 100);

const defaultIce = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
];

function parseIceServers(): Array<Record<string, unknown>> {
  if (!process.env.ICE_SERVERS) return defaultIce;
  try {
    const parsed = JSON.parse(process.env.ICE_SERVERS);
    if (!Array.isArray(parsed) || parsed.length === 0) throw new Error("Lista vacía");
    return parsed;
  } catch (error) {
    console.warn("[orbit] ICE_SERVERS no es un JSON válido; se usará STUN público.", error);
    return defaultIce;
  }
}

export const env = {
  nodeEnv: process.env.NODE_ENV ?? "development",
  isProduction: process.env.NODE_ENV === "production",
  port: int(process.env.PORT, 4000, 1, 65535),
  host: process.env.HOST ?? "0.0.0.0",
  jwtSecret: process.env.JWT_SECRET ?? "orbit-development-secret-change-me",
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? "7d",
  dataDir: path.resolve(serverRoot, process.env.DATA_DIR ?? "data"),
  uploadDir: path.resolve(serverRoot, process.env.UPLOAD_DIR ?? "uploads"),
  serverRoot,
  clientDist: path.resolve(serverRoot, "..", "desktop", "dist"),
  publicUrl: process.env.PUBLIC_URL?.replace(/\/$/, "") ?? "",
  maxUploadBytes: maxUploadMb * 1024 * 1024,
  maxUploadMb,
  iceServers: parseIceServers(),
  version: "1.0.0",
} as const;

if (env.isProduction && env.jwtSecret === "orbit-development-secret-change-me") {
  console.error("[orbit] Define un JWT_SECRET seguro antes de usar Orbit en producción.");
  process.exit(1);
}
