import type { Server, Socket } from "socket.io";
import { db } from "../db.js";
import { env } from "../env.js";
import type { UserRow } from "../lib/models.js";
import { toPublicUser } from "../lib/models.js";
import {
  getChannelAccess,
  getConversationUserIds,
  getDmAccess,
  type ConversationType,
} from "../lib/permissions.js";
import { callRoom } from "./rooms.js";
import { emitToUsers } from "./emitters.js";

interface MediaState {
  micEnabled: boolean;
  cameraEnabled: boolean;
  screenSharing: boolean;
}

interface CallPeer {
  socketId: string;
  userId: string;
  user: ReturnType<typeof toPublicUser>;
  state: MediaState;
  joinedAt: string;
}

interface CallSession {
  key: string;
  type: ConversationType;
  conversationId: string;
  serverId: string | null;
  channelType: "text" | "voice" | null;
  kind: "voice" | "video";
  peers: Map<string, CallPeer>;
  createdAt: string;
}

const sessions = new Map<string, CallSession>();
const MAX_PARTICIPANTS = 8;

export interface CallConversation {
  type: ConversationType;
  id: string;
  name: string;
  subtitle: string;
  avatarUrl: string | null;
}

interface JoinCallPayload {
  type: ConversationType;
  conversationId: string;
  kind?: "voice" | "video";
  state?: Partial<MediaState>;
}

interface CallSignalPayload {
  callKey?: string;
  targetSocketId: string;
  data: unknown;
}

function keyFor(type: ConversationType, conversationId: string): string {
  return `${type}:${conversationId}`;
}

function normaliseState(state?: Partial<MediaState>): MediaState {
  return {
    micEnabled: state?.micEnabled !== false,
    cameraEnabled: state?.cameraEnabled === true,
    screenSharing: state?.screenSharing === true,
  };
}

export function getCallConversation(
  type: ConversationType,
  conversationId: string,
  viewerId: string,
): CallConversation | null {
  if (type === "dm") {
    const access = getDmAccess(conversationId, viewerId);
    if (!access) return null;
    if (!access.otherUserId) {
      return { type, id: conversationId, name: "Llamada", subtitle: "Mensaje directo", avatarUrl: null };
    }
    const other = db
      .prepare("SELECT * FROM users WHERE id = ?")
      .get(access.otherUserId) as UserRow | undefined;
    if (!other) return null;
    return {
      type,
      id: conversationId,
      name: other.display_name,
      subtitle: `@${other.username}`,
      avatarUrl: other.avatar_url,
    };
  }

  const access = getChannelAccess(conversationId, viewerId);
  if (!access) return null;
  return {
    type,
    id: conversationId,
    name: access.channel.type === "voice" ? access.channel.name : `#${access.channel.name}`,
    subtitle: access.server.name,
    avatarUrl: null,
  };
}

function voiceSnapshotForServer(serverId: string) {
  const channels: Array<{
    channelId: string;
    participants: Array<{
      userId: string;
      user: CallPeer["user"];
      state: MediaState;
    }>;
  }> = [];

  for (const session of sessions.values()) {
    if (session.serverId !== serverId) continue;
    if (session.channelType !== "voice") continue;
    channels.push({
      channelId: session.conversationId,
      participants: [...session.peers.values()].map((peer) => ({
        userId: peer.userId,
        user: peer.user,
        state: peer.state,
      })),
    });
  }
  return channels;
}

export function getVoiceSnapshot(serverId: string) {
  return voiceSnapshotForServer(serverId);
}

function broadcastVoiceActivity(io: Server, session: CallSession): void {
  if (!session.serverId || session.channelType !== "voice") return;
  io.to(`server:${session.serverId}`).emit("voice:activity", {
    channelId: session.conversationId,
    participants: [...session.peers.values()].map((peer) => ({
      userId: peer.userId,
      user: peer.user,
      state: peer.state,
    })),
  });
}

function publicPeer(peer: CallPeer) {
  return {
    socketId: peer.socketId,
    userId: peer.userId,
    user: peer.user,
    state: peer.state,
    joinedAt: peer.joinedAt,
  };
}

function cleanupSession(io: Server, session: CallSession): void {
  if (session.peers.size > 0) return;
  sessions.delete(session.key);
  if (session.serverId && session.channelType === "voice") {
    io.to(`server:${session.serverId}`).emit("voice:activity", {
      channelId: session.conversationId,
      participants: [],
    });
  }
  emitToUsers(
    io,
    getConversationUserIds(session.type, session.conversationId),
    "call:ended",
    { callKey: session.key, type: session.type, conversationId: session.conversationId },
  );
}

function endDirectCall(io: Server, session: CallSession): void {
  // En un mensaje directo la llamada es de dos personas: si una sale,
  // la llamada termina para la otra en lugar de dejarle esperando sola.
  sessions.delete(session.key);
  for (const peer of session.peers.values()) {
    io.sockets.sockets.get(peer.socketId)?.leave(
      callRoom(session.type, session.conversationId),
    );
  }
  session.peers.clear();
  emitToUsers(
    io,
    getConversationUserIds(session.type, session.conversationId),
    "call:ended",
    { callKey: session.key, type: session.type, conversationId: session.conversationId },
  );
}

function removePeer(io: Server, socket: Socket, session: CallSession, reason: string): void {
  if (!session.peers.has(socket.id)) return;

  session.peers.delete(socket.id);
  socket.leave(callRoom(session.type, session.conversationId));
  socket.to(callRoom(session.type, session.conversationId)).emit("call:peer-left", {
    callKey: session.key,
    socketId: socket.id,
    reason,
  });

  if (session.serverId && session.channelType === "voice") {
    broadcastVoiceActivity(io, session);
  }
  if (session.type === "dm") {
    endDirectCall(io, session);
    return;
  }
  cleanupSession(io, session);
}

function accessForJoin(payload: JoinCallPayload, userId: string): {
  sessionConversation: CallConversation;
  serverId: string | null;
  channelType: "text" | "voice" | null;
} | null {
  if (payload.type !== "channel" && payload.type !== "dm") return null;
  const conversation = getCallConversation(payload.type, payload.conversationId, userId);
  if (!conversation) return null;

  if (payload.type === "channel") {
    const access = getChannelAccess(payload.conversationId, userId);
    if (!access) return null;
    return {
      sessionConversation: conversation,
      serverId: access.server.id,
      channelType: access.channel.type,
    };
  }
  return { sessionConversation: conversation, serverId: null, channelType: null };
}

function ackError(ack: unknown, message: string) {
  if (typeof ack === "function") ack({ ok: false, error: message });
}

export function registerCallHandlers(io: Server, socket: Socket): void {
  const user = socket.data.user as UserRow;

  socket.on("call:join", (payload: JoinCallPayload, ack?: (response: unknown) => void) => {
    try {
      if (!payload || typeof payload !== "object") {
        ackError(ack, "Solicitud de llamada no válida.");
        return;
      }
      const access = accessForJoin(payload, user.id);
      if (!access) {
        ackError(ack, "No tienes acceso a esta conversación.");
        return;
      }

      const key = keyFor(payload.type, payload.conversationId);
      let session = sessions.get(key);
      const isNewSession = !session;
      if (!session) {
        session = {
          key,
          type: payload.type,
          conversationId: payload.conversationId,
          serverId: access.serverId,
          channelType: access.channelType,
          kind: payload.kind === "video" ? "video" : "voice",
          peers: new Map(),
          createdAt: new Date().toISOString(),
        };
        sessions.set(key, session);
      }

      if (session.peers.has(socket.id)) {
        ack?.({
          ok: true,
          callKey: key,
          conversation: access.sessionConversation,
          participants: [...session.peers.values()].map(publicPeer),
          iceServers: env.iceServers,
        });
        return;
      }

      if (session.peers.size >= MAX_PARTICIPANTS) {
        ackError(ack, "La llamada está llena (máximo 8 personas).");
        if (isNewSession) sessions.delete(key);
        return;
      }

      const existingPeers = [...session.peers.values()].map(publicPeer);
      const peer: CallPeer = {
        socketId: socket.id,
        userId: user.id,
        user: toPublicUser(user),
        state: normaliseState(payload.state),
        joinedAt: new Date().toISOString(),
      };

      socket.join(callRoom(session.type, session.conversationId));
      session.peers.set(socket.id, peer);

      socket.to(callRoom(session.type, session.conversationId)).emit("call:peer-joined", {
        callKey: key,
        peer: publicPeer(peer),
      });

      ack?.({
        ok: true,
        callKey: key,
        conversation: access.sessionConversation,
        participants: existingPeers,
        kind: session.kind,
        iceServers: env.iceServers,
      });

      if (session.type === "dm") {
        const members = getConversationUserIds("dm", session.conversationId).filter(
          (id) => id !== user.id,
        );
        if (session.peers.size === 1) {
          emitToUsers(io, members, "call:incoming", {
            callKey: key,
            type: "dm",
            conversationId: session.conversationId,
            conversation: {
              type: "dm",
              id: session.conversationId,
              name: user.display_name,
              subtitle: `@${user.username}`,
              avatarUrl: user.avatar_url,
            },
            from: toPublicUser(user),
            kind: payload.kind === "video" ? "video" : "voice",
          });
        } else {
          emitToUsers(io, members, "call:accepted", {
            callKey: key,
            type: "dm",
            conversationId: session.conversationId,
            by: toPublicUser(user),
          });
        }
      }

      if (session.channelType === "voice" && session.serverId) {
        broadcastVoiceActivity(io, session);
      }
    } catch (error) {
      console.error("[orbit] call:join", error);
      ackError(ack, "No se pudo iniciar la llamada.");
    }
  });

  socket.on("call:signal", (payload: CallSignalPayload) => {
    try {
      if (!payload || typeof payload.targetSocketId !== "string") return;
      const target = io.sockets.sockets.get(payload.targetSocketId);
      if (!target) return;

      let sharedSession: CallSession | undefined;
      for (const session of sessions.values()) {
        if (session.peers.has(socket.id) && session.peers.has(payload.targetSocketId)) {
          sharedSession = session;
          break;
        }
      }
      if (!sharedSession) return;

      const serialised = JSON.stringify(payload.data ?? {});
      if (serialised.length > 250_000) return;

      target.emit("call:signal", {
        from: socket.id,
        fromUserId: user.id,
        callKey: sharedSession.key,
        data: payload.data,
      });
    } catch (error) {
      console.warn("[orbit] Señal de llamada descartada", error);
    }
  });

  socket.on(
    "call:state",
    (payload: { callKey?: string; state?: Partial<MediaState> }) => {
      try {
        const session = [...sessions.values()].find((item) => item.peers.has(socket.id));
        if (!session) return;
        const peer = session.peers.get(socket.id);
        if (!peer) return;
        peer.state = normaliseState({ ...peer.state, ...payload?.state });
        socket.to(callRoom(session.type, session.conversationId)).emit("call:peer-state", {
          callKey: session.key,
          socketId: socket.id,
          state: peer.state,
        });
        if (session.channelType === "voice") broadcastVoiceActivity(io, session);
      } catch (error) {
        console.warn("[orbit] call:state", error);
      }
    },
  );

  socket.on("call:leave", () => {
    try {
      for (const session of [...sessions.values()]) {
        if (session.peers.has(socket.id)) removePeer(io, socket, session, "left");
      }
    } catch (error) {
      console.warn("[orbit] call:leave", error);
    }
  });

  socket.on(
    "call:decline",
    (payload: { callKey?: string; conversationId?: string }) => {
      try {
        if (!payload?.callKey) return;
        const session = sessions.get(payload.callKey);
        if (!session) return;
        if (!getConversationUserIds(session.type, session.conversationId).includes(user.id)) {
          return;
        }
        io.to(callRoom(session.type, session.conversationId)).emit("call:declined", {
          callKey: session.key,
          by: toPublicUser(user),
          type: session.type,
          conversationId: session.conversationId,
        });
      } catch (error) {
        console.warn("[orbit] call:decline", error);
      }
    },
  );

  socket.on("disconnect", () => {
    for (const session of [...sessions.values()]) {
      if (session.peers.has(socket.id)) removePeer(io, socket, session, "disconnected");
    }
  });
}

export function activeCallCount(): number {
  return sessions.size;
}
