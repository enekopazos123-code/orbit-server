import { io, type Socket } from "socket.io-client";
import { getServerUrl } from "./api";

let socket: Socket | null = null;
let currentToken: string | null = null;
let currentUrl: string | null = null;

export function connectSocket(token: string): Socket {
  const url = getServerUrl();
  if (socket && currentToken === token && currentUrl === url) {
    if (!socket.connected) socket.connect();
    return socket;
  }

  if (socket) {
    socket.removeAllListeners();
    socket.disconnect();
  }

  currentToken = token;
  currentUrl = url;
  socket = io(url, {
    auth: { token },
    transports: ["websocket", "polling"],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 800,
    reconnectionDelayMax: 6_000,
    timeout: 12_000,
  });

  return socket;
}

export function getSocket(): Socket | null {
  return socket;
}

export function disconnectSocket(): void {
  if (socket) {
    socket.removeAllListeners();
    socket.disconnect();
  }
  socket = null;
  currentToken = null;
  currentUrl = null;
}
