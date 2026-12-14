export type AccentName = "violet" | "cyan" | "sunset" | "emerald";

const ACCENT_KEY = "orbit.accent";
const MOTION_KEY = "orbit.reduceMotion";
const SOUND_KEY = "orbit.sound";

export const accents: Array<{ id: AccentName; label: string; colors: [string, string] }> = [
  { id: "violet", label: "Nebulosa", colors: ["#7c5cff", "#22d3ee"] },
  { id: "cyan", label: "Púlsar", colors: ["#22d3ee", "#6366f1"] },
  { id: "sunset", label: "Amanecer", colors: ["#fb7185", "#a855f7"] },
  { id: "emerald", label: "Cometa", colors: ["#34d399", "#0ea5e9"] },
];

export function getAccent(): AccentName {
  try {
    const value = localStorage.getItem(ACCENT_KEY);
    if (value === "violet" || value === "cyan" || value === "sunset" || value === "emerald") {
      return value;
    }
  } catch {
    // Almacenamiento no disponible.
  }
  return "violet";
}

export function applyAccent(accent: AccentName): void {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.accent = accent;
  try {
    localStorage.setItem(ACCENT_KEY, accent);
  } catch {
    // Ignorado.
  }
}

export function getReduceMotion(): boolean {
  try {
    return localStorage.getItem(MOTION_KEY) === "true";
  } catch {
    return false;
  }
}

export function applyReduceMotion(reduced: boolean): void {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.reduceMotion = String(reduced);
  try {
    localStorage.setItem(MOTION_KEY, String(reduced));
  } catch {
    // Ignorado.
  }
}

export function soundEnabled(): boolean {
  try {
    return localStorage.getItem(SOUND_KEY) !== "off";
  } catch {
    return true;
  }
}

export function setSoundEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(SOUND_KEY, enabled ? "on" : "off");
  } catch {
    // Ignorado.
  }
}

export function applyPreferences(): void {
  applyAccent(getAccent());
  applyReduceMotion(getReduceMotion());
}
