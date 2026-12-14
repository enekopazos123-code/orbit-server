import { Crown, ShieldCheck, UserPlus } from "lucide-react";
import { useChatStore } from "../../store/chat";
import { useUiStore } from "../../store/ui";
import { cn, fallbackCopy, presenceStatus } from "../../lib/utils";
import type { ServerMember } from "../../types";
import { Avatar, StatusDot } from "../ui/Avatar";

const EMPTY_MEMBERS: ServerMember[] = [];

export function MemberSidebar({ serverId }: { serverId: string }) {
  const members = useChatStore((state) => state.members[serverId] ?? EMPTY_MEMBERS);
  const online = useChatStore((state) => state.online);
  const openModal = useUiStore((state) => state.openModal);
  const toast = useUiStore((state) => state.toast);
  const server = useChatStore((state) =>
    state.servers.find((item) => item.id === serverId),
  );

  const sorted = [...members].sort((a, b) => {
    const rank = { owner: 0, admin: 1, member: 2 } as const;
    if (rank[a.role] !== rank[b.role]) return rank[a.role] - rank[b.role];
    const aOnline = Boolean(online[a.user.id]);
    const bOnline = Boolean(online[b.user.id]);
    if (aOnline !== bOnline) return aOnline ? -1 : 1;
    return a.user.displayName.localeCompare(b.user.displayName, "es");
  });

  const onlineMembers = sorted.filter((member) => online[member.user.id]);
  const offlineMembers = sorted.filter((member) => !online[member.user.id]);

  const invite = async () => {
    if (!server) return;
    try {
      await fallbackCopy(server.inviteCode);
      toast({
        kind: "success",
        title: "Invitación copiada",
        description: `Comparte el código ${server.inviteCode}.`,
      });
    } catch {
      toast({
        kind: "info",
        title: "Código de invitación",
        description: server.inviteCode,
      });
    }
  };

  const renderMember = (member: ServerMember) => {
    const status = presenceStatus(member.user, online);
    return (
      <button
        key={member.user.id}
        className={cn("member-row", status === "offline" && "offline")}
        onClick={() => openModal({ type: "profile", userId: member.user.id })}
      >
        <Avatar user={member.user} size={32} status={status} showStatus />
        <span className="member-copy">
          <span className="member-name">
            {member.role === "owner" && <Crown size={12} className="member-role-owner" />}
            {member.role === "admin" && <ShieldCheck size={12} className="member-role-admin" />}
            <span>{member.user.displayName}</span>
            {member.user.isBot && <span className="bot-badge">BOT</span>}
          </span>
          <span className="member-status">
            {member.user.customStatus || `@${member.user.username}`}
          </span>
        </span>
      </button>
    );
  };

  return (
    <aside className="member-sidebar" aria-label="Miembros">
      <div className="member-sidebar-header">
        <div>
          <span className="eyebrow-mini">En este espacio</span>
          <h2>Miembros</h2>
        </div>
        <button
          className="icon-btn"
          onClick={() => void invite()}
          data-tooltip="Copiar invitación"
          aria-label="Copiar invitación"
        >
          <UserPlus size={17} />
        </button>
      </div>

      <div className="member-sidebar-scroll">
        {onlineMembers.length > 0 && (
          <div className="member-group">
            <div className="member-group-title">
              <span>En línea</span>
              <span className="member-group-count">{onlineMembers.length}</span>
            </div>
            {onlineMembers.map(renderMember)}
          </div>
        )}

        {offlineMembers.length > 0 && (
          <div className="member-group">
            <div className="member-group-title">
              <span>Desconectados</span>
              <span className="member-group-count">{offlineMembers.length}</span>
            </div>
            {offlineMembers.map(renderMember)}
          </div>
        )}

        {members.length === 0 && (
          <div className="member-sidebar-empty">
            <StatusDot status="offline" size={10} />
            <p>Cargando los miembros del servidor…</p>
          </div>
        )}
      </div>
    </aside>
  );
}
