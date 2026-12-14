import { useId } from "react";
import { cn } from "../../lib/utils";

export function OrbitMark({
  size = 40,
  className,
  withBackground = true,
}: {
  size?: number;
  className?: string;
  withBackground?: boolean;
}) {
  const id = useId().replace(/:/g, "");
  const gradientId = `orbit-grad-${id}`;
  const glowId = `orbit-glow-${id}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradientId} x1="12" y1="8" x2="54" y2="58" gradientUnits="userSpaceOnUse">
          <stop stopColor="#9d7bff" />
          <stop offset="0.48" stopColor="#7c5cff" />
          <stop offset="1" stopColor="#22d3ee" />
        </linearGradient>
        <radialGradient id={glowId} cx="0" cy="0" r="1" gradientTransform="translate(32 32) rotate(90) scale(30)" gradientUnits="userSpaceOnUse">
          <stop stopColor="#a78bfa" stopOpacity="0.45" />
          <stop offset="1" stopColor="#a78bfa" stopOpacity="0" />
        </radialGradient>
      </defs>
      {withBackground && (
        <rect
          x="1"
          y="1"
          width="62"
          height="62"
          rx="19"
          fill="#0d0d17"
          stroke="rgba(255,255,255,0.09)"
        />
      )}
      <circle cx="32" cy="32" r="29" fill={`url(#${glowId})`} />
      <ellipse
        cx="32"
        cy="32"
        rx="23"
        ry="9.5"
        transform="rotate(-27 32 32)"
        stroke={`url(#${gradientId})`}
        strokeWidth="2.4"
      />
      <ellipse
        cx="32"
        cy="32"
        rx="17"
        ry="6.5"
        transform="rotate(36 32 32)"
        stroke="rgba(255,255,255,0.18)"
        strokeWidth="1.2"
      />
      <circle cx="32" cy="32" r="9.5" fill={`url(#${gradientId})`} />
      <circle cx="29" cy="29" r="2.6" fill="rgba(255,255,255,0.35)" />
      <circle cx="52.5" cy="21" r="2.4" fill="#22d3ee" />
      <circle cx="13" cy="45" r="1.7" fill="#c4b5fd" />
    </svg>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("wordmark", className)}>
      Orbit<span className="wordmark-dot">.</span>
    </span>
  );
}

export function BrandLockup({ compact = false }: { compact?: boolean }) {
  return (
    <div className={cn("brand-lockup", compact && "brand-lockup-compact")}>
      <OrbitMark size={compact ? 30 : 36} />
      <div className="brand-lockup-text">
        <Wordmark />
        {!compact && <span>Tu comunidad. En órbita.</span>}
      </div>
    </div>
  );
}
