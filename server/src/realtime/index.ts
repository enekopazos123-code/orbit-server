import type { Server as HttpServer } from "node:http";
import { Server as SocketServer } from "socket.io";
import { db } from "../db.js";
import type { UserRow } from "../lib/models.js";
import { verifyAccessToken } from "../lib/tokens.js";
import { registerCallHandlers } from "./calls.js";
import { registerChatHandlers } from "./chat.js";
import { addPresence, onlineUserIds, removePresence } from "./presence.js";
import { serverRoom, userRoom } from "./rooms.js";

export function createRealtime(httpServer: HttpServer): SocketServer {
  const io = new SocketServer(httpServer, {
    cors: {
      origin: "*",
      methods: ["GET", "POST"],
    },
    maxHttpBufferSize: 1_500_000,
    pingTimeout: 25_000,
    pingInterval: 20_000,
  });

  io.use((socket, next) => {
    try {
      const header = socket.handshake.headers.authorization;
      const bearer = typeof header === "string" && header.startsWith("Bearer ")
        ? header.slice(7)
        : null;
      const token =
        (typeof socket.handshake.auth?.token === "string"
          ? socket.handshake.auth.token
          : null) ?? bearer;

      if (!token) {
        next(new Error("unauthorized"));
        return;
      }
      const payload = verifyAccessToken(token);
      if (!payload) {
        next(new Error("session_expired"));
        return;
      }
      const user = db.prepare("SELECT * FROM users WHERE id = ?").get(payload.sub) as
        | UserRow
        | undefined;
      if (!user || user.is_bot) {
        next(new Error("unauthorized"));
        return;
      }
      socket.data.user = user;
      next();
    } catch {
      next(new Error("unauthorized"));
    }
  });

  io.on("connection", (socket) => {
    const user = socket.data.user as UserRow;
    socket.join(userRoom(user.id));

    const servers = db
      .prepare("SELECT server_id FROM server_members WHERE user_id = ?")
      .all(user.id) as Array<{ server_id: string }>;
    for (const server of servers) {
      socket.join(serverRoom(server.server_id));
    }

    const firstConnection = addPresence(user.id, socket.id);
    socket.emit("presence:snapshot", { online: onlineUserIds() });

    if (firstConnection) {
      io.emit("presence:update", {
        userId: user.id,
        online: true,
        preferredStatus: user.preferred_status,
        customStatus: user.custom_status,
      });
    }

    registerChatHandlers(io, socket);
    registerCallHandlers(io, socket);

    socket.on("disconnect", () => {
      const lastConnection = removePresence(user.id, socket.id);
      if (lastConnection) {
        const lastSeenAt = new Date().toISOString();
        db.prepare("UPDATE users SET last_seen_at = ? WHERE id = ?").run(lastSeenAt, user.id);
        io.emit("presence:update", {
          userId: user.id,
          online: false,
          lastSeenAt,
        });
      }
    });

    socket.on("error", (error) => {
      console.warn(`[orbit] Socket error (${user.username}):`, error);
    });
  });

  return io;
}
