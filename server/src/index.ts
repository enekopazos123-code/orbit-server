import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { createServer } from "node:http";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { env } from "./env.js";
import { errorHandler, notFoundHandler } from "./lib/http.js";
import { authRouter } from "./routes/auth.js";
import { bootstrapRouter } from "./routes/bootstrap.js";
import { configRouter } from "./routes/config.js";
import { dmsRouter } from "./routes/dms.js";
import { invitesRouter, serversRouter } from "./routes/servers.js";
import { messagesRouter } from "./routes/messages.js";
import { uploadsRouter } from "./routes/uploads.js";
import { usersRouter } from "./routes/users.js";
import { createRealtime } from "./realtime/index.js";
import { onlineCount } from "./realtime/presence.js";
import { activeCallCount } from "./realtime/calls.js";

const app = express();
const httpServer = createServer(app);
const io = createRealtime(httpServer);
app.set("io", io);
app.set("trust proxy", 1);

app.disable("x-powered-by");
app.use(
  helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        baseUri: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", "data:", "blob:", "http:", "https:"],
        mediaSrc: ["'self'", "blob:", "http:", "https:"],
        connectSrc: ["'self'", "http:", "https:", "ws:", "wss:"],
        fontSrc: ["'self'", "data:"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
        formAction: ["'self'"],
      },
    },
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: { policy: "cross-origin" },
  }),
);
app.use(cors({ origin: "*", methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"] }));
app.use(express.json({ limit: "1mb" }));

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 1500,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: (req) => req.path === "/api/health",
  handler: (_req, res) => {
    res.status(429).json({
      error: "Demasiadas peticiones. Espera unos minutos.",
      code: "rate_limited",
    });
  },
});
app.use("/api", apiLimiter);

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    name: "Orbit",
    version: env.version,
    online: onlineCount(),
    calls: activeCallCount(),
    uptime: Math.round(process.uptime()),
  });
});

app.use("/api/auth", authRouter);
app.use("/api/users", usersRouter);
app.use("/api/servers", serversRouter);
app.use("/api/invites", invitesRouter);
app.use("/api/dms", dmsRouter);
app.use("/api/uploads", uploadsRouter);
app.use("/api/conversations", messagesRouter);
app.use("/api/bootstrap", bootstrapRouter);
app.use("/api", configRouter);
app.use("/api", notFoundHandler);

app.use(
  "/uploads",
  express.static(env.uploadDir, {
    maxAge: "30d",
    immutable: true,
    index: false,
    setHeaders: (res) => {
      res.setHeader("X-Content-Type-Options", "nosniff");
    },
  }),
);
app.use("/uploads", (_req, res) => {
  res.status(404).json({ error: "Archivo no encontrado.", code: "not_found" });
});

const clientIndex = path.join(env.clientDist, "index.html");
if (fs.existsSync(clientIndex)) {
  app.use(
    express.static(env.clientDist, {
      index: false,
      maxAge: "1h",
      setHeaders: (res, filePath) => {
        if (filePath.endsWith(".html")) {
          res.setHeader("Cache-Control", "no-cache");
        }
      },
    }),
  );
  app.get("*", (req, res, next) => {
    if (req.path.startsWith("/api/") || req.path.startsWith("/uploads/")) {
      next();
      return;
    }
    res.sendFile(clientIndex);
  });
} else {
  app.get("/", (_req, res) => {
    res.type("html").send(`<!doctype html>
      <html lang="es"><head><meta charset="utf-8"><title>Orbit Server</title>
      <style>body{background:#08080f;color:#e9e9f2;font-family:system-ui;display:grid;place-items:center;height:100vh;margin:0}
      main{max-width:560px;padding:40px;border:1px solid #26263a;border-radius:20px;background:#101019}
      h1{margin:0 0 8px;font-size:36px}p{color:#9a9aae;line-height:1.6}a{color:#8b78ff}
      code{background:#1a1a28;padding:3px 6px;border-radius:6px;color:#c4b5fd}</style></head>
      <body><main><h1>Orbit API</h1>
      <p>El servidor está funcionando. El cliente web aún no está compilado.</p>
      <p>En desarrollo abre <a href="http://localhost:5173">http://localhost:5173</a>.</p>
      <p>Para compilar el cliente: <code>npm run build</code> y reinicia el servidor.</p>
      </main></body></html>`);
  });
}

app.use(notFoundHandler);
app.use(errorHandler);

function localAddresses(): string[] {
  const addresses: string[] = [];
  for (const entries of Object.values(os.networkInterfaces())) {
    for (const entry of entries ?? []) {
      if (entry.family === "IPv4" && !entry.internal) {
        addresses.push(`http://${entry.address}:${env.port}`);
      }
    }
  }
  return addresses;
}

httpServer.listen(env.port, env.host, () => {
  console.log("");
  console.log("  ◉  ORBIT SERVER");
  console.log(`     API:       http://localhost:${env.port}`);
  console.log(`     Salud:     http://localhost:${env.port}/api/health`);
  if (fs.existsSync(clientIndex)) {
    console.log(`     Cliente:   http://localhost:${env.port}`);
  } else {
    console.log("     Cliente:   http://localhost:5173 (Vite en desarrollo)");
  }
  const lan = localAddresses();
  if (lan.length > 0) {
    console.log("     Red local: " + lan.join("  ·  "));
  }
  console.log("");
});

let shuttingDown = false;
function shutdown(signal: string): void {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n[orbit] Cerrando (${signal})...`);
  io.close();
  httpServer.close(() => {
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 4000).unref();
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("unhandledRejection", (reason) => {
  console.error("[orbit] Promesa rechazada:", reason);
});
