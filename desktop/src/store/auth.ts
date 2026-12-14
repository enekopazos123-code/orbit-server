import { create } from "zustand";
import {
  ApiError,
  api,
  fetchPublicConfig,
  getServerUrl,
  getToken,
  normalizeServerUrl,
  saveServerUrl,
  saveToken,
} from "../lib/api";
import { disconnectSocket } from "../lib/socket";
import type { PublicConfig, User } from "../types";

type AuthStatus = "loading" | "anonymous" | "authenticated" | "error";

interface AuthState {
  status: AuthStatus;
  user: User | null;
  token: string | null;
  serverUrl: string;
  config: PublicConfig | null;
  connectionError: string | null;
  initialize: () => Promise<void>;
  checkServer: (url: string) => Promise<PublicConfig>;
  login: (identifier: string, password: string) => Promise<void>;
  register: (input: {
    email: string;
    username: string;
    displayName: string;
    password: string;
  }) => Promise<void>;
  logout: () => void;
  setServerUrl: (url: string) => void;
  updateUser: (user: User) => void;
  retry: () => Promise<void>;
}

interface AuthResponse {
  token: string;
  user: User;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  status: "loading",
  user: null,
  token: getToken(),
  serverUrl: getServerUrl(),
  config: null,
  connectionError: null,

  initialize: async () => {
    const serverUrl = getServerUrl();
    const token = getToken();
    set({ status: "loading", serverUrl, connectionError: null });

    try {
      const config = await fetchPublicConfig(serverUrl);
      set({ config });

      if (!token) {
        set({ status: "anonymous", user: null, token: null });
        return;
      }

      try {
        const data = await api<{ user: User }>("/api/auth/me");
        set({ status: "authenticated", user: data.user, token });
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          saveToken(null);
          set({ status: "anonymous", user: null, token: null });
          return;
        }
        throw error;
      }
    } catch (error) {
      if (token) {
        set({
          status: "error",
          user: null,
          token,
          connectionError:
            error instanceof Error
              ? error.message
              : "No se pudo conectar con el servidor de Orbit.",
        });
      } else {
        set({
          status: "anonymous",
          user: null,
          token: null,
          connectionError:
            error instanceof Error
              ? error.message
              : "No se pudo conectar con el servidor de Orbit.",
        });
      }
    }
  },

  retry: async () => {
    await get().initialize();
  },

  checkServer: async (url: string) => {
    const normalized = normalizeServerUrl(url);
    if (!normalized) {
      throw new ApiError("Escribe la dirección del servidor.");
    }
    const config = await fetchPublicConfig(normalized);
    saveServerUrl(normalized);
    set({ serverUrl: normalized, config, connectionError: null });
    return config;
  },

  login: async (identifier, password) => {
    const data = await api<AuthResponse>("/api/auth/login", {
      method: "POST",
      body: { identifier, password },
    });
    saveToken(data.token);
    set({
      status: "authenticated",
      user: data.user,
      token: data.token,
      connectionError: null,
    });
  },

  register: async (input) => {
    const data = await api<AuthResponse>("/api/auth/register", {
      method: "POST",
      body: input,
    });
    saveToken(data.token);
    set({
      status: "authenticated",
      user: data.user,
      token: data.token,
      connectionError: null,
    });
  },

  logout: () => {
    saveToken(null);
    disconnectSocket();
    set({ status: "anonymous", user: null, token: null });
  },

  setServerUrl: (url) => {
    const normalized = saveServerUrl(url);
    set({ serverUrl: normalized });
  },

  updateUser: (user) => set({ user }),
}));
