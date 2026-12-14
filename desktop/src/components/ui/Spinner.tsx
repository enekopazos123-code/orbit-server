import { cn } from "../../lib/utils";

export function Spinner({ size = 18, className }: { size?: number; className?: string }) {
  return (
    <span
      className={cn("spinner", className)}
      style={{ width: size, height: size }}
      role="status"
      aria-label="Cargando"
    />
  );
}

export function FullScreenLoader({ label = "Preparando tu órbita…" }: { label?: string }) {
  return (
    <div className="app-loader">
      <div className="app-loader-orbit" aria-hidden="true">
        <span className="loader-ring loader-ring-one" />
        <span className="loader-ring loader-ring-two" />
        <span className="loader-planet" />
      </div>
      <p>{label}</p>
    </div>
  );
}
