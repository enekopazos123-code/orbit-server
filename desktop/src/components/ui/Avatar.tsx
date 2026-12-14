import { mediaUrl } from "../../lib/api";
import { cn, gradientFor, initials } from "../../lib/utils";
import type { PresenceStatus, User } from "../../types";

export function StatusDot({
  status,
  size = 12,
  className,
}: {
  status: PresenceStatus;
  size?: number;
  className?: string;
}) {
  return (
    <span
      className={cn("status-dot", `status-${status}`, className)}
      style={{ width: size, height: size }}
      aria-label={status}
    />
  );
}

export function Avatar({
  user,
  name,
  src,
  size = 40,
  status,
  showStatus = false,
  className,
  square = false,
}: {
  user?: Pick<User, "id" | "displayName" | "username" | "avatarUrl"> | null;
  name?: string;
  src?: string | null;
  size?: number;
  status?: PresenceStatus;
  showStatus?: boolean;
  className?: string;
  square?: boolean;
}) {
  const displayName = name ?? user?.displayName ?? user?.username ?? "?";
  const image = mediaUrl(src ?? user?.avatarUrl ?? null);
  const seed = user?.id ?? displayName;
  const fontSize = Math.max(10, Math.round(size * 0.36));

  return (
    <span
      className={cn("avatar", square && "avatar-square", className)}
      style={{ width: size, height: size }}
    >
      {image ? (
        <img src={image} alt={displayName} draggable={false} />
      ) : (
        <span
          className="avatar-fallback"
          style={{ background: gradientFor(seed), fontSize }}
          aria-hidden="true"
        >
          {initials(displayName)}
        </span>
      )}
      {showStatus && status && <StatusDot status={status} size={Math.max(10, size * 0.28)} />}
    </span>
  );
}

export function ServerIcon({
  server,
  size = 48,
  active = false,
}: {
  server: { id: string; name: string; iconUrl: string | null };
  size?: number;
  active?: boolean;
}) {
  const image = mediaUrl(server.iconUrl);
  return (
    <span
      className={cn("server-icon", active && "server-icon-active")}
      style={{ width: size, height: size }}
    >
      {image ? (
        <img src={image} alt={server.name} draggable={false} />
      ) : (
        <span
          className="server-icon-fallback"
          style={{
            background: gradientFor(server.id),
            fontSize: Math.round(size * 0.32),
          }}
        >
          {initials(server.name)}
        </span>
      )}
    </span>
  );
}
