import { create } from "zustand";
import type { Socket } from "socket.io-client";
import { api } from "../lib/api";
import { playMessageSound } from "../lib/sound";
import { getSocket } from "../lib/socket";
import {
  getErrorMessage,
  previewText,
} from "../lib/utils";
import type {
  BootstrapData,
  Channel,
  Dm,
  Message,
  Server,
  ServerMember,
  TypingUser,
  User,
  VoiceParticipant,
} from "../types";
import { useUiStore } from "./ui";

const VIEW_KEY = "orbit.lastView";
const readTimers = new Map<string, number>();
const readSeqs = new Map<string, number>();
const typingTimers = new Map<string, number>();

const conversationKey = (type: string, id: string) => `${type}:${id}`;

function persistView(state: {
  activeServerId: string | null;
  activeChannelId: string | null;
  activeDmId: string | null;
}) {
  try {
    localStorage.setItem(
      VIEW_KEY,
      JSON.stringify({
        serverId: state.activeServerId,
        channelId: state.activeChannelId,
        dmId: state.activeDmId,
      }),
    );
  } catch {
    // El almacenamiento local puede no estar disponible.
  }
}

function readView(): { serverId?: string; channelId?: string; dmId?: string } {
  try {
    return JSON.parse(localStorage.getItem(VIEW_KEY) || "{}");
  } catch {
    return {};
  }
}

function mergeMessages(current: Message[], incoming: Message[]): Message[] {
  const map = new Map<string, Message>();
  for (const message of current) map.set(message.id, message);
  for (const message of incoming) map.set(message.id, message);
  return [...map.values()].sort((a, b) => a.seq - b.seq);
}

function sortDms(dms: Dm[]): Dm[] {
  return [...dms].sort((a, b) => {
    const aTime = a.lastMessage?.createdAt ?? a.createdAt;
    const bTime = b.lastMessage?.createdAt ?? b.createdAt;
    return bTime.localeCompare(aTime);
  });
}

interface ChatState {
  ready: boolean;
  loading: boolean;
  error: string | null;
  currentUser: User | null;
  servers: Server[];
  dms: Dm[];
  activeServerId: string | null;
  activeChannelId: string | null;
  activeDmId: string | null;
  members: Record<string, ServerMember[]>;
  messages: Record<string, Message[]>;
  hasMore: Record<string, boolean>;
  loadingMessages: Record<string, boolean>;
  typing: Record<string, TypingUser[]>;
  online: Record<string, true>;
  voiceStates: Record<string, VoiceParticipant[]>;
  memberSidebarOpen: boolean;
  realtimeConnected: boolean;

  bootstrap: () => Promise<void>;
  retryBootstrap: () => Promise<void>;
  selectServer: (serverId: string) => Promise<void>;
  selectChannel: (channelId: string) => Promise<void>;
  selectDm: (dmId: string) => Promise<void>;
  openChannel: (serverId: string, channelId: string) => Promise<void>;
  goHome: () => void;
  loadServerMembers: (serverId: string) => Promise<void>;
  loadMessages: (type: "channel" | "dm", id: string, force?: boolean) => Promise<void>;
  fetchOlderMessages: (type: "channel" | "dm", id: string) => Promise<void>;
  markConversationRead: (type: "channel" | "dm", id: string, seq?: number) => void;
  sendMessage: (
    type: "channel" | "dm",
    id: string,
    input: { content: string; uploadId?: string | null; replyToId?: string | null },
  ) => Promise<Message>;
  editMessage: (messageId: string, content: string) => Promise<void>;
  deleteMessage: (messageId: string) => Promise<void>;
  toggleReaction: (messageId: string, emoji: string) => void;
  sendTyping: (type: "channel" | "dm", id: string, active: boolean) => void;
  createServer: (name: string) => Promise<Server>;
  joinServer: (code: string) => Promise<Server>;
  createChannel: (
    serverId: string,
    input: { name: string; type: "text" | "voice"; topic?: string },
  ) => Promise<Channel>;
  createDm: (userId: string) => Promise<Dm>;
  searchUsers: (query: string) => Promise<User[]>;
  updateProfile: (input: {
    displayName?: string;
    bio?: string;
    customStatus?: string;
    preferredStatus?: "online" | "idle" | "dnd";
    avatarUrl?: string | null;
  }) => Promise<User>;
  toggleMemberSidebar: () => void;
  attachSocket: (socket: Socket) => () => void;
  reset: () => void;
}

const initialState = {
  ready: false,
  loading: true,
  error: null as string | null,
  currentUser: null as User | null,
  servers: [] as Server[],
  dms: [] as Dm[],
  activeServerId: null as string | null,
  activeChannelId: null as string | null,
  activeDmId: null as string | null,
  members: {} as Record<string, ServerMember[]>,
  messages: {} as Record<string, Message[]>,
  hasMore: {} as Record<string, boolean>,
  loadingMessages: {} as Record<string, boolean>,
  typing: {} as Record<string, TypingUser[]>,
  online: {} as Record<string, true>,
  voiceStates: {} as Record<string, VoiceParticipant[]>,
  memberSidebarOpen: true,
  realtimeConnected: false,
};

export const useChatStore = create<ChatState>((set, get) => ({
  ...initialState,

  bootstrap: async () => {
    set({ loading: true, error: null });
    try {
      const data = await api<BootstrapData>("/api/bootstrap");
      const online: Record<string, true> = {};
      for (const id of data.online) online[id] = true;
      // El arranque puede resolverse antes de que el socket termine de
      // conectarse; la persona que acaba de iniciar sesión está en línea.
      online[data.user.id] = true;
      const voiceStates: Record<string, VoiceParticipant[]> = {};
      for (const activity of data.voice) {
        if (activity.participants.length > 0) {
          voiceStates[activity.channelId] = activity.participants;
        }
      }

      set({
        ready: true,
        loading: false,
        currentUser: data.user,
        servers: data.servers,
        dms: sortDms(data.dms),
        online,
        voiceStates,
      });

      const saved = readView();
      const savedDm = saved.dmId ? data.dms.find((dm) => dm.id === saved.dmId) : null;
      if (savedDm) {
        await get().selectDm(savedDm.id);
        return;
      }

      const savedServer = saved.serverId
        ? data.servers.find((server) => server.id === saved.serverId)
        : null;
      const fallbackServer =
        data.servers.find((server) => server.role === "owner" && !server.isPublic) ??
        data.servers[0] ??
        null;
      const server = savedServer ?? fallbackServer;

      if (server) {
        const savedChannel = saved.channelId
          ? server.channels.find((channel) => channel.id === saved.channelId)
          : null;
        const channel =
          savedChannel ?? server.channels.find((item) => item.type === "text") ?? server.channels[0];
        set({
          activeServerId: server.id,
          activeChannelId: channel?.id ?? null,
          activeDmId: null,
        });
        persistView({
          activeServerId: server.id,
          activeChannelId: channel?.id ?? null,
          activeDmId: null,
        });
        void get().loadServerMembers(server.id);
        if (channel?.type === "text") {
          void get().loadMessages("channel", channel.id);
        }
        getSocket()?.emit("server:join", { serverId: server.id });
      } else {
        set({ activeServerId: null, activeChannelId: null, activeDmId: null });
      }
    } catch (error) {
      set({ loading: false, error: getErrorMessage(error) });
    }
  },

  retryBootstrap: async () => {
    await get().bootstrap();
  },

  loadServerMembers: async (serverId) => {
    try {
      const data = await api<{ members: ServerMember[] }>(`/api/servers/${serverId}/members`);
      set((state) => ({
        members: { ...state.members, [serverId]: data.members },
      }));
    } catch (error) {
      useUiStore.getState().toast({
        kind: "error",
        title: "No se pudieron cargar los miembros",
        description: getErrorMessage(error),
      });
    }
  },

  selectServer: async (serverId) => {
    const server = get().servers.find((item) => item.id === serverId);
    if (!server) return;
    const channel =
      server.channels.find((item) => item.type === "text") ?? server.channels[0] ?? null;
    set({
      activeServerId: server.id,
      activeChannelId: channel?.id ?? null,
      activeDmId: null,
    });
    persistView({
      activeServerId: server.id,
      activeChannelId: channel?.id ?? null,
      activeDmId: null,
    });
    void get().loadServerMembers(server.id);
    getSocket()?.emit("server:join", { serverId: server.id });
    if (channel?.type === "text") {
      await get().loadMessages("channel", channel.id);
    }
  },

  selectChannel: async (channelId) => {
    const state = get();
    const server = state.servers.find((item) =>
      item.channels.some((channel) => channel.id === channelId),
    );
    if (!server) return;
    const channel = server.channels.find((item) => item.id === channelId);
    if (!channel) return;

    set({
      activeServerId: server.id,
      activeChannelId: channel.id,
      activeDmId: null,
    });
    persistView({
      activeServerId: server.id,
      activeChannelId: channel.id,
      activeDmId: null,
    });

    if (channel.type === "text") {
      await get().loadMessages("channel", channel.id);
    }
    getSocket()?.emit("server:join", { serverId: server.id });
  },

  openChannel: async (serverId, channelId) => {
    set({ activeServerId: serverId, activeChannelId: channelId, activeDmId: null });
    persistView({ activeServerId: serverId, activeChannelId: channelId, activeDmId: null });
    void get().loadServerMembers(serverId);
    getSocket()?.emit("server:join", { serverId });
    const server = get().servers.find((item) => item.id === serverId);
    const channel = server?.channels.find((item) => item.id === channelId);
    if (channel?.type === "text") await get().loadMessages("channel", channelId);
  },

  selectDm: async (dmId) => {
    const dm = get().dms.find((item) => item.id === dmId);
    if (!dm) return;
    set({
      activeServerId: null,
      activeChannelId: null,
      activeDmId: dm.id,
    });
    persistView({ activeServerId: null, activeChannelId: null, activeDmId: dm.id });
    await get().loadMessages("dm", dm.id);
  },

  goHome: () => {
    set({ activeServerId: null, activeChannelId: null, activeDmId: null });
    persistView({ activeServerId: null, activeChannelId: null, activeDmId: null });
  },

  loadMessages: async (type, id, force = false) => {
    const key = conversationKey(type, id);
    const state = get();
    if (!force && state.messages[key]) {
      state.markConversationRead(type, id);
      return;
    }
    if (state.loadingMessages[key]) return;

    set((current) => ({
      loadingMessages: { ...current.loadingMessages, [key]: true },
    }));

    try {
      const data = await api<{ messages: Message[]; hasMore: boolean }>(
        `/api/conversations/${type}/${id}/messages?limit=50`,
      );
      set((current) => ({
        messages: {
          ...current.messages,
          [key]: mergeMessages(current.messages[key] ?? [], data.messages),
        },
        hasMore: { ...current.hasMore, [key]: data.hasMore },
        loadingMessages: { ...current.loadingMessages, [key]: false },
        dms:
          type === "dm"
            ? sortDms(
                current.dms.map((dm) =>
                  dm.id === id && data.messages.length > 0
                    ? {
                        ...dm,
                        lastMessage:
                          data.messages[data.messages.length - 1].seq >
                          (dm.lastMessage?.seq ?? -1)
                            ? data.messages[data.messages.length - 1]
                            : dm.lastMessage,
                      }
                    : dm,
                ),
              )
            : current.dms,
      }));
      get().markConversationRead(type, id);
    } catch (error) {
      set((current) => ({
        loadingMessages: { ...current.loadingMessages, [key]: false },
      }));
      useUiStore.getState().toast({
        kind: "error",
        title: "No se pudieron cargar los mensajes",
        description: getErrorMessage(error),
      });
    }
  },

  fetchOlderMessages: async (type, id) => {
    const key = conversationKey(type, id);
    const state = get();
    if (state.loadingMessages[key] || state.hasMore[key] === false) return;
    const oldest = state.messages[key]?.[0];
    if (!oldest) return;

    set((current) => ({
      loadingMessages: { ...current.loadingMessages, [key]: true },
    }));

    try {
      const data = await api<{ messages: Message[]; hasMore: boolean }>(
        `/api/conversations/${type}/${id}/messages?before=${oldest.seq}&limit=50`,
      );
      set((current) => ({
        messages: {
          ...current.messages,
          [key]: mergeMessages(current.messages[key] ?? [], data.messages),
        },
        hasMore: { ...current.hasMore, [key]: data.hasMore },
        loadingMessages: { ...current.loadingMessages, [key]: false },
      }));
    } catch (error) {
      set((current) => ({
        loadingMessages: { ...current.loadingMessages, [key]: false },
      }));
      useUiStore.getState().toast({
        kind: "error",
        title: "No se pudo cargar el historial",
        description: getErrorMessage(error),
      });
    }
  },

  markConversationRead: (type, id, seq) => {
    const state = get();
    const key = conversationKey(type, id);
    const list = state.messages[key] ?? [];
    const dm = state.dms.find((item) => item.id === id);
    const candidate =
      seq ?? list[list.length - 1]?.seq ?? (type === "dm" ? dm?.lastMessage?.seq : undefined);
    if (!candidate || candidate <= 0) return;

    const servers = state.servers.map((server) => {
      if (type !== "channel") return server;
      const channelIds = new Set(server.channels.map((channel) => channel.id));
      if (!channelIds.has(id)) return server;
      const previous = server.unreadByChannel[id] ?? 0;
      return {
        ...server,
        unread: Math.max(0, server.unread - previous),
        unreadByChannel: { ...server.unreadByChannel, [id]: 0 },
      };
    });
    set({
      servers,
      dms: state.dms.map((item) => (type === "dm" && item.id === id ? { ...item, unread: 0 } : item)),
    });

    const previousSeq = readSeqs.get(key) ?? 0;
    if (candidate <= previousSeq && readTimers.has(key)) return;
    readSeqs.set(key, Math.max(previousSeq, candidate));

    const existingTimer = readTimers.get(key);
    if (existingTimer) window.clearTimeout(existingTimer);
    const timer = window.setTimeout(() => {
      readTimers.delete(key);
      const readSeq = readSeqs.get(key) ?? candidate;
      const socket = getSocket();
      if (socket?.connected) {
        socket.emit("conversation:read", {
          type,
          conversationId: id,
          seq: readSeq,
        });
      } else {
        void api(`/api/conversations/${type}/${id}/read`, {
          method: "POST",
          body: { seq: readSeq },
        }).catch(() => undefined);
      }
    }, 450);
    readTimers.set(key, timer);
  },

  sendMessage: async (type, id, input) => {
    const message = await api<{ message: Message }>(
      `/api/conversations/${type}/${id}/messages`,
      {
        method: "POST",
        body: {
          content: input.content,
          uploadId: input.uploadId ?? null,
          replyToId: input.replyToId ?? null,
        },
      },
    );
    const key = conversationKey(type, id);
    set((state) => {
      const list = state.messages[key];
      if (!list) return {};
      const index = list.findIndex((item) => item.id === message.message.id);
      const next = [...list];
      if (index >= 0) next[index] = message.message;
      else next.push(message.message);
      next.sort((a, b) => a.seq - b.seq);
      return { messages: { ...state.messages, [key]: next } };
    });
    get().markConversationRead(type, id, message.message.seq);
    return message.message;
  },

  editMessage: async (messageId, content) => {
    const socket = getSocket();
    if (!socket?.connected) throw new Error("Sin conexión con el servidor.");
    return new Promise((resolve, reject) => {
      socket.emit(
        "message:edit",
        { messageId, content },
        (response: { ok: boolean; error?: string }) => {
          if (response?.ok) resolve();
          else reject(new Error(response?.error ?? "No se pudo editar el mensaje."));
        },
      );
    });
  },

  deleteMessage: async (messageId) => {
    const socket = getSocket();
    if (!socket?.connected) throw new Error("Sin conexión con el servidor.");
    return new Promise((resolve, reject) => {
      socket.emit(
        "message:delete",
        { messageId },
        (response: { ok: boolean; error?: string }) => {
          if (response?.ok) resolve();
          else reject(new Error(response?.error ?? "No se pudo borrar el mensaje."));
        },
      );
    });
  },

  toggleReaction: (messageId, emoji) => {
    const socket = getSocket();
    if (!socket?.connected) {
      useUiStore.getState().toast({
        kind: "error",
        title: "Sin conexión",
        description: "No se pudo enviar la reacción.",
      });
      return;
    }
    socket.emit("reaction:toggle", { messageId, emoji }, () => undefined);
  },

  sendTyping: (type, id, active) => {
    getSocket()?.emit("typing", { type, conversationId: id, active });
  },

  createServer: async (name) => {
    const data = await api<{ server: Server }>("/api/servers", {
      method: "POST",
      body: { name },
    });
    set((state) => ({ servers: [...state.servers, data.server] }));
    await get().selectServer(data.server.id);
    getSocket()?.emit("server:join", { serverId: data.server.id });
    useUiStore.getState().toast({
      kind: "success",
      title: "Servidor creado",
      description: `Tu nuevo espacio «${data.server.name}» está listo.`,
    });
    return data.server;
  },

  joinServer: async (code) => {
    const data = await api<{ server: Server }>("/api/servers/join", {
      method: "POST",
      body: { code },
    });
    set((state) => ({
      servers: [...state.servers.filter((server) => server.id !== data.server.id), data.server],
    }));
    await get().selectServer(data.server.id);
    getSocket()?.emit("server:join", { serverId: data.server.id });
    useUiStore.getState().toast({
      kind: "success",
      title: "Te has unido",
      description: `Bienvenido a «${data.server.name}».`,
    });
    return data.server;
  },

  createChannel: async (serverId, input) => {
    const data = await api<{ channel: Channel }>(`/api/servers/${serverId}/channels`, {
      method: "POST",
      body: input,
    });
    set((state) => ({
      servers: state.servers.map((server) =>
        server.id === serverId
          ? {
              ...server,
              channels: [...server.channels, data.channel].sort(
                (a, b) => a.position - b.position || a.name.localeCompare(b.name),
              ),
            }
          : server,
      ),
    }));
    await get().selectChannel(data.channel.id);
    useUiStore.getState().toast({
      kind: "success",
      title: "Canal creado",
      description:
        data.channel.type === "text"
          ? `#${data.channel.name} ya está disponible.`
          : `El canal de voz ${data.channel.name} está listo.`,
    });
    return data.channel;
  },

  createDm: async (userId) => {
    const data = await api<{ dm: Dm }>("/api/dms", {
      method: "POST",
      body: { userId },
    });
    set((state) => ({
      dms: sortDms([...state.dms.filter((dm) => dm.id !== data.dm.id), data.dm]),
    }));
    await get().selectDm(data.dm.id);
    return data.dm;
  },

  searchUsers: async (query) => {
    if (query.trim().length < 2) return [];
    const data = await api<{ users: User[] }>(
      `/api/users?q=${encodeURIComponent(query.trim())}`,
    );
    return data.users;
  },

  updateProfile: async (input) => {
    const data = await api<{ user: User }>("/api/users/me", {
      method: "PATCH",
      body: input,
    });
    set((state) => ({ currentUser: data.user }));
    return data.user;
  },

  toggleMemberSidebar: () =>
    set((state) => ({ memberSidebarOpen: !state.memberSidebarOpen })),

  attachSocket: (socket) => {
    set({ realtimeConnected: socket.connected });

    const onConnect = () =>
      set((state) => {
        const online = { ...state.online };
        if (state.currentUser) online[state.currentUser.id] = true;
        return { realtimeConnected: true, online };
      });
    const onDisconnect = () => set({ realtimeConnected: false });

    const onPresenceSnapshot = (payload: { online: string[] }) => {
      set((state) => {
        const online: Record<string, true> = {};
        for (const id of payload.online) online[id] = true;
        if (state.currentUser) online[state.currentUser.id] = true;
        return { online };
      });
    };

    const onPresenceUpdate = (payload: {
      userId: string;
      online: boolean;
      preferredStatus?: "online" | "idle" | "dnd";
      customStatus?: string;
      lastSeenAt?: string;
    }) => {
      set((state) => {
        const online = { ...state.online };
        if (payload.online) online[payload.userId] = true;
        else if (payload.userId === state.currentUser?.id && state.realtimeConnected) {
          // Un aviso de desconexión propio con el socket todavía abierto es
          // una carrera de reconexión: no apagues la presencia local.
          return {};
        } else delete online[payload.userId];

        const patchUser = (user: User): User =>
          user.id === payload.userId
            ? {
                ...user,
                preferredStatus: payload.preferredStatus ?? user.preferredStatus,
                customStatus: payload.customStatus ?? user.customStatus,
                lastSeenAt: payload.lastSeenAt ?? user.lastSeenAt,
              }
            : user;

        return {
          online,
          currentUser: state.currentUser ? patchUser(state.currentUser) : null,
          dms: state.dms.map((dm) => ({ ...dm, otherUser: patchUser(dm.otherUser) })),
          members: Object.fromEntries(
            Object.entries(state.members).map(([serverId, list]) => [
              serverId,
              list.map((member) => ({ ...member, user: patchUser(member.user) })),
            ]),
          ),
        };
      });
    };

    const onUserUpdated = (user: User) => {
      set((state) => ({
        currentUser:
          state.currentUser?.id === user.id ? { ...state.currentUser, ...user } : state.currentUser,
        dms: state.dms.map((dm) =>
          dm.otherUser.id === user.id ? { ...dm, otherUser: user } : dm,
        ),
        members: Object.fromEntries(
          Object.entries(state.members).map(([serverId, list]) => [
            serverId,
            list.map((member) =>
              member.user.id === user.id ? { ...member, user } : member,
            ),
          ]),
        ),
      }));
    };

    const onReadUpdate = (payload: {
      type: "channel" | "dm";
      conversationId: string;
      unread: number;
    }) => {
      set((state) => {
        if (payload.type === "dm") {
          return {
            dms: state.dms.map((dm) =>
              dm.id === payload.conversationId ? { ...dm, unread: payload.unread } : dm,
            ),
          };
        }
        return {
          servers: state.servers.map((server) => {
            if (!server.channels.some((channel) => channel.id === payload.conversationId)) {
              return server;
            }
            const previous = server.unreadByChannel[payload.conversationId] ?? 0;
            return {
              ...server,
              unread: Math.max(0, server.unread - previous + payload.unread),
              unreadByChannel: {
                ...server.unreadByChannel,
                [payload.conversationId]: payload.unread,
              },
            };
          }),
        };
      });
    };

    const upsertMessage = (message: Message) => {
      set((state) => {
        const key = conversationKey(message.conversationType, message.conversationId);
        const existing = state.messages[key];
        let messages = state.messages;
        if (existing) {
          const index = existing.findIndex((item) => item.id === message.id);
          const next = [...existing];
          if (index >= 0) next[index] = message;
          else next.push(message);
          next.sort((a, b) => a.seq - b.seq);
          messages = { ...state.messages, [key]: next };
        }

        let dms = state.dms;
        if (message.conversationType === "dm") {
          dms = sortDms(
            state.dms.map((dm) =>
              dm.id === message.conversationId
                ? {
                    ...dm,
                    lastMessage:
                      !dm.lastMessage || dm.lastMessage.seq <= message.seq
                        ? message
                        : dm.lastMessage,
                  }
                : dm,
            ),
          );
        }
        return { messages, dms };
      });
    };

    const incrementUnread = (type: "channel" | "dm", id: string) => {
      set((state) => {
        if (type === "dm") {
          return {
            dms: state.dms.map((dm) =>
              dm.id === id ? { ...dm, unread: dm.unread + 1 } : dm,
            ),
          };
        }
        return {
          servers: state.servers.map((server) => {
            if (!server.channels.some((channel) => channel.id === id)) return server;
            return {
              ...server,
              unread: server.unread + 1,
              unreadByChannel: {
                ...server.unreadByChannel,
                [id]: (server.unreadByChannel[id] ?? 0) + 1,
              },
            };
          }),
        };
      });
    };

    const onMessageNew = (message: Message) => {
      const state = get();
      upsertMessage(message);
      const active =
        state.activeDmId === message.conversationId ||
        state.activeChannelId === message.conversationId;
      const self = state.currentUser?.id === message.author.id;
      if (self) {
        if (active) get().markConversationRead(message.conversationType, message.conversationId, message.seq);
        return;
      }

      const focused = typeof document !== "undefined" && document.hasFocus();
      if (active && focused) {
        get().markConversationRead(message.conversationType, message.conversationId, message.seq);
        return;
      }

      incrementUnread(message.conversationType, message.conversationId);
      playMessageSound();

      const current = get();
      const dm = message.conversationType === "dm"
        ? current.dms.find((item) => item.id === message.conversationId)
        : null;
      const server = message.conversationType === "channel"
        ? current.servers.find((item) =>
            item.channels.some((channel) => channel.id === message.conversationId),
          )
        : null;
      const mentioned = current.currentUser
        ? message.content.toLowerCase().includes(`@${current.currentUser.username}`)
        : false;

      useUiStore.getState().toast({
        kind: "message",
        title: mentioned
          ? `${message.author.displayName} te mencionó`
          : message.author.displayName,
        description: previewText(message) || "Nuevo mensaje",
        avatarUrl: message.author.avatarUrl,
        onClick: () => {
          if (dm) void get().selectDm(dm.id);
          else if (server) void get().openChannel(server.id, message.conversationId);
        },
      });
    };

    const onMessageUpdated = (message: Message) => {
      upsertMessage(message);
    };

    const onMessageDeleted = (payload: {
      messageId: string;
      conversationType: "channel" | "dm";
      conversationId: string;
    }) => {
      set((state) => {
        const key = conversationKey(payload.conversationType, payload.conversationId);
        const list = state.messages[key];
        const nextList = list?.filter((message) => message.id !== payload.messageId);
        return {
          messages: nextList ? { ...state.messages, [key]: nextList } : state.messages,
          dms:
            payload.conversationType === "dm"
              ? state.dms.map((dm) =>
                  dm.id === payload.conversationId &&
                  dm.lastMessage?.id === payload.messageId
                    ? { ...dm, lastMessage: null }
                    : dm,
                )
              : state.dms,
        };
      });
    };

    const onReactions = (payload: {
      messageId: string;
      conversationType: "channel" | "dm";
      conversationId: string;
      reactions: Message["reactions"];
    }) => {
      set((state) => {
        const key = conversationKey(payload.conversationType, payload.conversationId);
        const list = state.messages[key];
        if (!list) return {};
        return {
          messages: {
            ...state.messages,
            [key]: list.map((message) =>
              message.id === payload.messageId
                ? { ...message, reactions: payload.reactions }
                : message,
            ),
          },
        };
      });
    };

    const onTyping = (payload: {
      type: "channel" | "dm";
      conversationId: string;
      user: { id: string; displayName: string; username: string };
      active: boolean;
    }) => {
      const state = get();
      if (payload.user.id === state.currentUser?.id) return;
      const activeConversation =
        state.activeDmId === payload.conversationId ||
        state.activeChannelId === payload.conversationId;
      if (!activeConversation) return;

      const key = conversationKey(payload.type, payload.conversationId);
      const timerKey = `${key}:${payload.user.id}`;
      const existingTimer = typingTimers.get(timerKey);
      if (existingTimer) window.clearTimeout(existingTimer);

      if (!payload.active) {
        typingTimers.delete(timerKey);
        set((current) => ({
          typing: {
            ...current.typing,
            [key]: (current.typing[key] ?? []).filter((item) => item.userId !== payload.user.id),
          },
        }));
        return;
      }

      set((current) => {
        const list = (current.typing[key] ?? []).filter(
          (item) => item.userId !== payload.user.id,
        );
        list.push({
          userId: payload.user.id,
          displayName: payload.user.displayName,
          expiresAt: Date.now() + 4000,
        });
        return { typing: { ...current.typing, [key]: list } };
      });

      const timer = window.setTimeout(() => {
        typingTimers.delete(timerKey);
        set((current) => ({
          typing: {
            ...current.typing,
            [key]: (current.typing[key] ?? []).filter(
              (item) => item.userId !== payload.user.id,
            ),
          },
        }));
      }, 4200);
      typingTimers.set(timerKey, timer);
    };

    const onChannelCreated = (payload: { serverId: string; channel: Channel }) => {
      set((state) => ({
        servers: state.servers.map((server) =>
          server.id === payload.serverId &&
          !server.channels.some((channel) => channel.id === payload.channel.id)
            ? {
                ...server,
                channels: [...server.channels, payload.channel].sort(
                  (a, b) => a.position - b.position || a.name.localeCompare(b.name),
                ),
              }
            : server,
        ),
      }));
    };

    const onServerUpdated = (payload: { serverId: string; name: string }) => {
      set((state) => ({
        servers: state.servers.map((server) =>
          server.id === payload.serverId ? { ...server, name: payload.name } : server,
        ),
      }));
    };

    const onMemberJoined = (payload: { serverId: string; member: ServerMember }) => {
      set((state) => {
        const existing = state.members[payload.serverId] ?? [];
        if (existing.some((member) => member.user.id === payload.member.user.id)) {
          return {};
        }
        return {
          members: {
            ...state.members,
            [payload.serverId]: [...existing, payload.member],
          },
          servers: state.servers.map((server) =>
            server.id === payload.serverId
              ? { ...server, memberCount: server.memberCount + 1 }
              : server,
          ),
        };
      });
    };

    const onDmCreated = (payload: { dm: Dm }) => {
      set((state) => ({
        dms: sortDms([...state.dms.filter((dm) => dm.id !== payload.dm.id), payload.dm]),
      }));
      useUiStore.getState().toast({
        kind: "message",
        title: payload.dm.otherUser.displayName,
        description: "Ha abierto una conversación contigo.",
        avatarUrl: payload.dm.otherUser.avatarUrl,
        onClick: () => void get().selectDm(payload.dm.id),
      });
    };

    const onVoiceActivity = (payload: {
      channelId: string;
      participants: VoiceParticipant[];
    }) => {
      set((state) => {
        const voiceStates = { ...state.voiceStates };
        if (payload.participants.length === 0) delete voiceStates[payload.channelId];
        else voiceStates[payload.channelId] = payload.participants;
        return { voiceStates };
      });
    };

    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on("presence:snapshot", onPresenceSnapshot);
    socket.on("presence:update", onPresenceUpdate);
    socket.on("user:updated", onUserUpdated);
    socket.on("read:update", onReadUpdate);
    socket.on("message:new", onMessageNew);
    socket.on("message:updated", onMessageUpdated);
    socket.on("message:deleted", onMessageDeleted);
    socket.on("message:reactions", onReactions);
    socket.on("typing:update", onTyping);
    socket.on("server:channel-created", onChannelCreated);
    socket.on("server:updated", onServerUpdated);
    socket.on("server:member-joined", onMemberJoined);
    socket.on("dm:created", onDmCreated);
    socket.on("voice:activity", onVoiceActivity);

    if (socket.connected) set({ realtimeConnected: true });

    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off("presence:snapshot", onPresenceSnapshot);
      socket.off("presence:update", onPresenceUpdate);
      socket.off("user:updated", onUserUpdated);
      socket.off("read:update", onReadUpdate);
      socket.off("message:new", onMessageNew);
      socket.off("message:updated", onMessageUpdated);
      socket.off("message:deleted", onMessageDeleted);
      socket.off("message:reactions", onReactions);
      socket.off("typing:update", onTyping);
      socket.off("server:channel-created", onChannelCreated);
      socket.off("server:updated", onServerUpdated);
      socket.off("server:member-joined", onMemberJoined);
      socket.off("dm:created", onDmCreated);
      socket.off("voice:activity", onVoiceActivity);
    };
  },

  reset: () => {
    for (const timer of readTimers.values()) window.clearTimeout(timer);
    readTimers.clear();
    readSeqs.clear();
    for (const timer of typingTimers.values()) window.clearTimeout(timer);
    typingTimers.clear();
    set({ ...initialState });
  },
}));
