import type { Attachment, PublicConfig } from "../types";

const SERVER_URL_KEY = "orbit.serverUrl";
const TOKEN_KEY = "orbit.token";

export class ApiError extends Error {
  status: number;
  code: string;
  details?: { field?: string };

  constructor(
    message: string,
    status = 0,
    code = "network_error",
    details?: { field?: string },
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function normalizeServerUrl(value: string): string {
  let input = value.trim();
  if (!input) return "";
  if (!/^https?:\/\//i.test(input)) input = `http://${input}`;
  input = input.replace(/\/+$/, "");
  return input;
}

export function defaultServerUrl(): string {
  if (typeof window === "undefined") return "http://localhost:4000";
  const stored = localStorage.getItem(SERVER_URL_KEY);
  if (stored) return normalizeServerUrl(stored);
  const { protocol, hostname, port } = window.location;
  const isTauri =
    hostname === "tauri.localhost" ||
    protocol === "tauri:" ||
    "__TAURI_INTERNALS__" in window;
  if (
    !isTauri &&
    (protocol === "http:" || protocol === "https:") &&
    hostname !== "localhost" &&
    hostname !== "127.0.0.1" &&
    port !== "5173"
  ) {
    return `${protocol}//${window.location.host}`;
  }
  return "http://localhost:4000";
}

export function getServerUrl(): string {
  if (typeof window === "undefined") return "http://localhost:4000";
  return normalizeServerUrl(localStorage.getItem(SERVER_URL_KEY) || defaultServerUrl());
}

export function saveServerUrl(url: string): string {
  const normalized = normalizeServerUrl(url);
  localStorage.setItem(SERVER_URL_KEY, normalized);
  return normalized;
}

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function saveToken(token: string | null): void {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  headers?: HeadersInit;
  signal?: AbortSignal;
  timeoutMs?: number;
}

export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const token = getToken();
  const headers = new Headers(options.headers);
  if (options.body !== undefined) headers.set("Content-Type", "application/json");
  if (token) headers.set("Authorization", `Bearer ${token}`);

  let response: Response;
  try {
    response = await fetch(`${getServerUrl()}${path}`, {
      method: options.method ?? "GET",
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: options.signal ?? AbortSignal.timeout(options.timeoutMs ?? 20_000),
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new ApiError("La conexión ha tardado demasiado. Inténtalo de nuevo.");
    }
    throw new ApiError(
      "No se pudo conectar con el servidor. Comprueba tu conexión y la dirección del servidor.",
    );
  }

  if (!response.ok) {
    let payload: {
      error?: string;
      code?: string;
      details?: { field?: string };
    } = {};
    try {
      payload = await response.json();
    } catch {
      // Respuesta sin JSON.
    }

    if (response.status === 401 && token) {
      window.dispatchEvent(new CustomEvent("orbit:unauthorized"));
    }

    throw new ApiError(
      payload.error ?? `La petición ha fallado (${response.status}).`,
      response.status,
      payload.code ?? "http_error",
      payload.details,
    );
  }

  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export async function fetchPublicConfig(urlOverride?: string): Promise<PublicConfig> {
  const base = urlOverride ? normalizeServerUrl(urlOverride) : getServerUrl();
  let response: Response;
  try {
    response = await fetch(`${base}/api/config`, {
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    throw new ApiError(
      "No se pudo conectar con el servidor. Revisa la dirección e inténtalo otra vez.",
    );
  }
  if (!response.ok) {
    throw new ApiError("El servidor no responde correctamente.");
  }
  return (await response.json()) as PublicConfig;
}

export function mediaUrl(path: string | null | undefined): string {
  if (!path) return "";
  if (/^(https?:|data:|blob:)/i.test(path)) return path;
  return `${getServerUrl()}${path.startsWith("/") ? path : `/${path}`}`;
}

export async function uploadFile(
  file: File,
  onProgress?: (percentage: number) => void,
): Promise<Attachment> {
  const token = getToken();
  if (!token) throw new ApiError("Necesitas iniciar sesión.", 401, "unauthorized");

  return new Promise<Attachment>((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("POST", `${getServerUrl()}/api/uploads`);
    request.setRequestHeader("Authorization", `Bearer ${token}`);
    request.timeout = 120_000;

    request.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };

    request.onerror = () => {
      reject(new ApiError("No se pudo subir el archivo. Comprueba tu conexión."));
    };
    request.ontimeout = () => {
      reject(new ApiError("La subida ha tardado demasiado. Prueba con un archivo más pequeño."));
    };
    request.onload = () => {
      try {
        const payload = JSON.parse(request.responseText || "{}");
        if (request.status >= 200 && request.status < 300 && payload.upload) {
          onProgress?.(100);
          resolve(payload.upload as Attachment);
          return;
        }
        if (request.status === 401) {
          window.dispatchEvent(new CustomEvent("orbit:unauthorized"));
        }
        reject(
          new ApiError(
            payload.error ?? "No se pudo subir el archivo.",
            request.status,
            payload.code ?? "upload_error",
          ),
        );
      } catch {
        reject(new ApiError("El servidor devolvió una respuesta no válida."));
      }
    };

    const form = new FormData();
    form.append("file", file);
    request.send(form);
  });
}
