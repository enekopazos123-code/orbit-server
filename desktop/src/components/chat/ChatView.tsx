import { useState } from "react";
import {
  Hash,
  MessageCircle,
  Phone,
  Search,
  Users,
  Video,
  WifiOff,
} from "lucide-react";
import { useChatStore } from "../../store/chat";
import { useUiStore } from "../../store/ui";
import { useVoiceStore } from "../../store/voice";
import { cn, presenceStatus } from "../../lib/utils";
import type { Message } from "../../types";
import { Avatar } from "../ui/Avatar";
import { MemberSidebar } from "../layout/MemberSidebar";
import { MessageComposer } from "./MessageComposer";
import { MessageList } from "./MessageList";

export function ChatView() {
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const activeChannelId = useChatStore((state) => state.activeChannelId);
  const activeDmId = useChatStore((state) => state.activeDmId);
  const servers = useChatStore((state) => state.servers);
  const dms = useChatStore((state) => state.dms);
  const online = useChatStore((state) => state.online);
  const memberSidebarOpen = useChatStore((state) => state.memberSidebarOpen);
  const toggleMemberSidebar = useChatStore((state) => state.toggleMemberSidebar);
  const membersByServer = useChatStore((state) => state.members);
  const realtimeConnected = useChatStore((state) => state.realtimeConnected);
  const openModal = useUiStore((state) => state.openModal);
  const joinCall = useVoiceStore((state) => state.joinCall);
  const callPhase = useVoiceStore((state) => state.phase);
  const currentCallId = useVoiceStore((state) => state.conversation?.id);
  const incoming = useVoiceStore((state) => state.incoming);

  const dm = activeDmId ? dms.find((item) => item.id === activeDmId) : null;
  const server = activeChannelId
    ? servers.find((item) => item.channels.some((channel) => channel.id === activeChannelId))
    : null;
  const channel = activeChannelId
    ? server?.channels.find((item) => item.id === activeChannelId)
    : null;

  if (!dm && !channel) {
    return (
      <div className="chat-view chat-view-empty">
        <div className="chat-empty-hero">
          <span className="chat-empty-orbit" aria-hidden="true">
            <span className="chat-empty-planet" />
            <span className="chat-empty-ring" />
          </span>
          <h2>Elige una conversación</h2>
          <p>Selecciona un canal, abre un mensaje directo o crea un nuevo espacio.</p>
          <div className="chat-empty-actions">
            <button className="btn btn-primary" onClick={() => openModal({ type: "new-dm" })}>
              <MessageCircle size={17} />
              Nueva conversación
            </button>
            <button className="btn btn-secondary" onClick={() => openModal({ type: "create-server" })}>
              Crear servidor
            </button>
          </div>
        </div>
      </div>
    );
  }

  const conversationType = dm ? "dm" : "channel";
  const conversationId = dm ? dm.id : channel!.id;
  const status = dm ? presenceStatus(dm.otherUser, online) : null;
  const inThisCall =
    callPhase !== "idle" && currentCallId === conversationId;

  const startCall = (kind: "voice" | "video") => {
    if (inThisCall || incoming) return;
    if (dm) {
      void joinCall(
        {
          type: "dm",
          id: dm.id,
          name: dm.otherUser.displayName,
          subtitle: `@${dm.otherUser.username}`,
          avatarUrl: dm.otherUser.avatarUrl,
          voiceChannel: false,
        },
        kind,
      );
    }
  };

  return (
    <section className={cn("chat-view", dm && "chat-view-dm")}>
      {!realtimeConnected && (
        <div className="realtime-banner">
          <WifiOff size={14} />
          Reconectando con Orbit… los mensajes nuevos pueden tardar en llegar.
        </div>
      )}

      <header className="chat-header">
        <div className="chat-header-main">
          {dm ? (
            <>
              <Avatar
                user={dm.otherUser}
                size={34}
                status={status ?? "offline"}
                showStatus
                className="chat-header-avatar"
              />
              <div className="chat-title">
                <h1>{dm.otherUser.displayName}</h1>
                <span>
                  {status === "online"
                    ? dm.otherUser.customStatus || "En línea"
                    : status === "idle"
                      ? "Ausente"
                      : status === "dnd"
                        ? "No molestar"
                        : `@${dm.otherUser.username}`}
                </span>
              </div>
            </>
          ) : (
            <>
              <span className="chat-header-channel-icon">
                <Hash size={21} />
              </span>
              <div className="chat-title">
                <h1>{channel!.name}</h1>
                <span>{channel!.topic || server?.name}</span>
              </div>
            </>
          )}
        </div>

        <div className="chat-header-actions">
          {dm && (
            <>
              <button
                className={cn("icon-btn", inThisCall && "active")}
                onClick={() => startCall("voice")}
                disabled={inThisCall}
                data-tooltip={inThisCall ? "Llamada en curso" : "Llamada de voz"}
                data-tooltip-pos="bottom"
                aria-label="Llamada de voz"
              >
                <Phone size={18} />
              </button>
              <button
                className={cn("icon-btn", inThisCall && "active")}
                onClick={() => startCall("video")}
                disabled={inThisCall}
                data-tooltip={inThisCall ? "Llamada en curso" : "Videollamada"}
                data-tooltip-pos="bottom"
                aria-label="Videollamada"
              >
                <Video size={19} />
              </button>
            </>
          )}
          <button
            className="icon-btn"
            onClick={() => openModal({ type: "search" })}
            data-tooltip="Buscar en la conversación"
            data-tooltip-pos="bottom"
            aria-label="Buscar en la conversación"
          >
            <Search size={18} />
          </button>
          {!dm && (
            <button
              className={cn("icon-btn", memberSidebarOpen && "active")}
              onClick={toggleMemberSidebar}
              data-tooltip={memberSidebarOpen ? "Ocultar miembros" : "Mostrar miembros"}
              data-tooltip-pos="bottom"
              aria-label="Mostrar miembros"
            >
              <Users size={18} />
            </button>
          )}
        </div>
      </header>

      <div className="chat-main">
        <div className="chat-column">
          <MessageList
            type={conversationType}
            id={conversationId}
            onReply={setReplyTo}
            onProfile={(user) => openModal({ type: "profile", userId: user.id })}
            onOpenImage={(src, name) => openModal({ type: "lightbox", src, name })}
            emptyTitle={
              dm
                ? `Empieza a hablar con ${dm.otherUser.displayName}`
                : `Bienvenido a #${channel!.name}`
            }
            emptyDescription={
              dm
                ? "Los mensajes directos son privados. Envía el primero y rompe el hielo."
                : channel!.topic || "Este es el comienzo del canal. Envía el primer mensaje."
            }
            members={server ? (membersByServer[server.id] ?? []) : undefined}
          />

          <MessageComposer
            type={conversationType}
            id={conversationId}
            replyTo={replyTo}
            onCancelReply={() => setReplyTo(null)}
            placeholder={
              dm
                ? `Escribe a ${dm.otherUser.displayName}…`
                : `Enviar un mensaje a #${channel!.name}`
            }
          />
        </div>

        {!dm && server && memberSidebarOpen && (
          <MemberSidebar serverId={server.id} />
        )}
      </div>
    </section>
  );
}
