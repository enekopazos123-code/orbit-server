import { useState } from "react";
import {
  ChevronDown,
  Copy,
  Hash,
  Link2,
  MessageSquarePlus,
  Plus,
  Volume2,
} from "lucide-react";
import { useChatStore } from "../../store/chat";
import { useUiStore } from "../../store/ui";
import { cn, fallbackCopy } from "../../lib/utils";
import { Avatar } from "../ui/Avatar";
import { UserPanel } from "./UserPanel";

export function ServerSidebar() {
  const activeServerId = useChatStore((state) => state.activeServerId);
  const servers = useChatStore((state) => state.servers);
  const activeChannelId = useChatStore((state) => state.activeChannelId);
  const selectChannel = useChatStore((state) => state.selectChannel);
  const voiceStates = useChatStore((state) => state.voiceStates);
  const openModal = useUiStore((state) => state.openModal);
  const toast = useUiStore((state) => state.toast);
  const [menuOpen, setMenuOpen] = useState(false);

  const server = servers.find((item) => item.id === activeServerId);
  if (!server) return null;

  const canManage = server.role === "owner" || server.role === "admin";
  const textChannels = server.channels.filter((channel) => channel.type === "text");
  const voiceChannels = server.channels.filter((channel) => channel.type === "voice");

  const copyInvite = async () => {
    try {
      await fallbackCopy(server.inviteCode);
      setMenuOpen(false);
      toast({
        kind: "success",
        title: "Invitación copiada",
        description: `Comparte el código ${server.inviteCode} para que se unan a ${server.name}.`,
      });
    } catch {
      toast({
        kind: "error",
        title: "No se pudo copiar",
        description: `El código de invitación es ${server.inviteCode}`,
      });
    }
  };

  return (
    <aside className="sidebar server-sidebar">
      <div className="sidebar-header server-header-wrap">
        <button className="server-header" onClick={() => setMenuOpen((open) => !open)}>
          <span className="server-header-name">{server.name}</span>
          <ChevronDown size={16} className={cn("server-header-chevron", menuOpen && "open")} />
        </button>

        {menuOpen && (
          <>
            <button
              className="menu-dismiss"
              aria-label="Cerrar menú"
              onClick={() => setMenuOpen(false)}
            />
            <div className="server-menu">
              <div className="server-menu-heading">
                <span>{server.name}</span>
                <small>{server.memberCount} miembros</small>
              </div>
              <button onClick={copyInvite}>
                <Copy size={15} />
                Copiar invitación
              </button>
              <button
                onClick={() => {
                  setMenuOpen(false);
                  openModal({ type: "new-dm" });
                }}
              >
                <MessageSquarePlus size={15} />
                Iniciar un mensaje directo
              </button>
              {canManage && (
                <button
                  onClick={() => {
                    setMenuOpen(false);
                    openModal({ type: "create-channel", serverId: server.id });
                  }}
                >
                  <Plus size={15} />
                  Crear un canal
                </button>
              )}
            </div>
          </>
        )}
      </div>

      <div className="sidebar-scroll">
        <div className="channel-section">
          <div className="channel-section-title">
            <span>Canales de texto</span>
            {canManage && (
              <button
                className="channel-add"
                onClick={() => openModal({ type: "create-channel", serverId: server.id })}
                aria-label="Crear canal de texto"
              >
                <Plus size={14} />
              </button>
            )}
          </div>
          {textChannels.map((channel) => {
            const unread = server.unreadByChannel[channel.id] ?? 0;
            const active = activeChannelId === channel.id;
            return (
              <button
                key={channel.id}
                className={cn("channel-item", active && "active", unread > 0 && "unread")}
                onClick={() => void selectChannel(channel.id)}
                title={channel.topic || `#${channel.name}`}
              >
                <Hash size={17} className="channel-icon" />
                <span className="channel-name">{channel.name}</span>
                {unread > 0 && <span className="channel-unread">{unread > 99 ? "99+" : unread}</span>}
              </button>
            );
          })}
          {textChannels.length === 0 && (
            <p className="channel-empty">No hay canales de texto todavía.</p>
          )}
        </div>

        <div className="channel-section">
          <div className="channel-section-title">
            <span>Canales de voz</span>
            {canManage && (
              <button
                className="channel-add"
                onClick={() => openModal({ type: "create-channel", serverId: server.id })}
                aria-label="Crear canal de voz"
              >
                <Plus size={14} />
              </button>
            )}
          </div>
          {voiceChannels.map((channel) => {
            const active = activeChannelId === channel.id;
            const participants = voiceStates[channel.id] ?? [];
            return (
              <div key={channel.id}>
                <button
                  className={cn("channel-item", active && "active")}
                  onClick={() => void selectChannel(channel.id)}
                >
                  <Volume2 size={17} className="channel-icon" />
                  <span className="channel-name">{channel.name}</span>
                  {participants.length > 0 && (
                    <span className="voice-count">{participants.length}</span>
                  )}
                </button>
                {participants.length > 0 && (
                  <div className="voice-peek">
                    {participants.slice(0, 4).map((participant) => (
                      <div className="voice-peek-person" key={participant.userId}>
                        <Avatar user={participant.user} size={20} />
                        <span>{participant.user.displayName}</span>
                      </div>
                    ))}
                    {participants.length > 4 && (
                      <span className="voice-peek-more">+{participants.length - 4}</span>
                    )}
                  </div>
                )}
              </div>
            );
          })}
          {voiceChannels.length === 0 && (
            <p className="channel-empty">Crea un canal de voz para hablar.</p>
          )}
        </div>

        <div className="sidebar-spacer" />

        <button className="invite-card" onClick={copyInvite}>
          <span className="invite-card-icon">
            <Link2 size={17} />
          </span>
          <span>
            <strong>Invita a tu gente</strong>
            <small>Código: {server.inviteCode}</small>
          </span>
          <Copy size={14} className="invite-copy" />
        </button>
      </div>

      <UserPanel />
    </aside>
  );
}
