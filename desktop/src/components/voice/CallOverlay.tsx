import { useEffect, useState } from "react";
import {
  ChevronDown,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Phone,
  PhoneOff,
  Video,
  X,
} from "lucide-react";
import { mediaUrl } from "../../lib/api";
import { useChatStore } from "../../store/chat";
import { useVoiceStore } from "../../store/voice";
import { cn, formatDuration, initials } from "../../lib/utils";
import { Avatar } from "../ui/Avatar";
import { Spinner } from "../ui/Spinner";
import { CallControls } from "./CallControls";
import { CallParticipant } from "./CallParticipant";

function useCallTimer(startedAt: number | null): string {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!startedAt) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [startedAt]);
  return startedAt ? formatDuration((now - startedAt) / 1000) : "00:00";
}

function IncomingCallCard() {
  const incoming = useVoiceStore((state) => state.incoming);
  const accept = useVoiceStore((state) => state.acceptIncoming);
  const decline = useVoiceStore((state) => state.declineIncoming);
  const [accepting, setAccepting] = useState(false);
  const incomingKey = incoming?.callKey ?? null;

  useEffect(() => {
    // Cada llamada entrante vuelve a habilitar el botón de aceptar.
    setAccepting(false);
  }, [incomingKey]);

  if (!incoming) return null;

  const image = mediaUrl(incoming.from.avatarUrl);

  return (
    <div className="incoming-call-backdrop">
      <div className="incoming-call-card">
        <div className="incoming-call-pulse" aria-hidden="true">
          <span className="incoming-ring incoming-ring-one" />
          <span className="incoming-ring incoming-ring-two" />
          <span className="incoming-ring incoming-ring-three" />
        </div>
        <span className="incoming-call-label">
          {incoming.kind === "video" ? <Video size={14} /> : <Phone size={14} />}
          Llamada {incoming.kind === "video" ? "de vídeo" : "de voz"} entrante
        </span>
        <div className="incoming-avatar">
          {image ? (
            <img src={image} alt={incoming.from.displayName} />
          ) : (
            <span
              className="incoming-avatar-fallback"
              style={{ background: "linear-gradient(135deg, #7c5cff, #22d3ee)" }}
            >
              {initials(incoming.from.displayName)}
            </span>
          )}
        </div>
        <h2>{incoming.from.displayName}</h2>
        <p>@{incoming.from.username} te está llamando</p>
        <div className="incoming-actions">
          <button
            className="incoming-btn incoming-decline"
            onClick={decline}
            aria-label="Rechazar llamada"
          >
            <PhoneOff size={22} />
            <span>Rechazar</span>
          </button>
          <button
            className="incoming-btn incoming-accept"
            onClick={() => {
              setAccepting(true);
              void accept();
            }}
            disabled={accepting}
            aria-label="Aceptar llamada"
          >
            {accepting ? <Spinner size={22} /> : <Phone size={22} />}
            <span>Aceptar</span>
          </button>
        </div>
        <span className="incoming-hint">Al aceptar se usará tu micrófono.</span>
      </div>
    </div>
  );
}

export function CallOverlay() {
  const phase = useVoiceStore((state) => state.phase);
  const conversation = useVoiceStore((state) => state.conversation);
  const participants = useVoiceStore((state) => state.participants);
  const remoteStreams = useVoiceStore((state) => state.remoteStreams);
  const localStream = useVoiceStore((state) => state.localStream);
  const cameraStream = useVoiceStore((state) => state.cameraStream);
  const screenStream = useVoiceStore((state) => state.screenStream);
  const currentUser = useChatStore((state) => state.currentUser);
  const micEnabled = useVoiceStore((state) => state.micEnabled);
  const cameraEnabled = useVoiceStore((state) => state.cameraEnabled);
  const screenSharing = useVoiceStore((state) => state.screenSharing);
  const startedAt = useVoiceStore((state) => state.startedAt);
  const minimized = useVoiceStore((state) => state.minimized);
  const minimize = useVoiceStore((state) => state.minimizeCall);
  const restore = useVoiceStore((state) => state.restoreCall);
  const leaveCall = useVoiceStore((state) => state.leaveCall);
  const elapsed = useCallTimer(phase === "active" ? startedAt : null);

  if (!conversation || conversation.voiceChannel || phase === "idle") {
    return <IncomingCallCard />;
  }

  const remoteList = Object.values(participants);
  const selfStream = screenSharing ? screenStream : cameraEnabled ? cameraStream : localStream;

  if (minimized && phase === "active") {
    return (
      <>
        <IncomingCallCard />
        <div className="call-chip">
          <span className="call-chip-pulse" />
          <div className="call-chip-copy">
            <strong>{conversation.name}</strong>
            <span>{elapsed}</span>
          </div>
          <div className="call-chip-actions">
            <button
              className={cn("icon-btn", !micEnabled && "danger")}
              onClick={() => useVoiceStore.getState().toggleMic()}
              aria-label="Micrófono"
            >
              {micEnabled ? <Mic size={15} /> : <MicOff size={15} />}
            </button>
            <button className="icon-btn" onClick={restore} aria-label="Restaurar llamada">
              <Maximize2 size={16} />
            </button>
            <button className="icon-btn danger" onClick={leaveCall} aria-label="Colgar">
              <PhoneOff size={16} />
            </button>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <IncomingCallCard />
      <div className={cn("call-overlay", minimized && "call-overlay-minimized")}>
        <header className="call-overlay-header">
          <div className="call-overlay-title">
            <span className="call-overlay-orb" aria-hidden="true" />
            <div>
              <strong>{conversation.name}</strong>
              <span>
                {phase === "joining"
                  ? "Conectando…"
                  : `${elapsed} · ${remoteList.length + 1} en la llamada`}
              </span>
            </div>
          </div>
          <div className="call-overlay-head-actions">
            {phase === "active" && (
              <button
                className="icon-btn"
                onClick={minimized ? restore : minimize}
                aria-label={minimized ? "Restaurar" : "Minimizar"}
              >
                {minimized ? <Maximize2 size={16} /> : <Minimize2 size={16} />}
              </button>
            )}
            <button className="icon-btn" onClick={leaveCall} aria-label="Cerrar llamada">
              <X size={16} />
            </button>
          </div>
        </header>

        {phase === "joining" ? (
          <div className="call-connecting">
            <Spinner size={24} />
            <span>Preparando el audio y el vídeo…</span>
            <button className="btn btn-ghost btn-sm" onClick={leaveCall}>
              Cancelar
            </button>
          </div>
        ) : (
          <div className={cn("call-overlay-stage", remoteList.length === 0 && "solo")}>
            <CallParticipant
              participant={{
                id: "self",
                user: currentUser,
                name: currentUser?.displayName,
                stream: selfStream ?? null,
                micEnabled,
                cameraEnabled,
                screenSharing,
                isSelf: true,
              }}
            />
            {remoteList.map((peer) => (
              <CallParticipant
                key={peer.socketId}
                participant={{
                  id: peer.socketId,
                  user: peer.user,
                  stream: remoteStreams[peer.socketId] ?? null,
                  micEnabled: peer.state.micEnabled,
                  cameraEnabled: peer.state.cameraEnabled,
                  screenSharing: peer.state.screenSharing,
                  connectionState: peer.connectionState,
                }}
              />
            ))}
          </div>
        )}

        {phase === "active" && remoteList.length === 0 && (
          <div className="call-waiting">
            <span className="call-waiting-dots">
              <i />
              <i />
              <i />
            </span>
            Esperando a que {conversation.name} responda…
          </div>
        )}

        <footer className="call-overlay-footer">
          <CallControls compact={minimized} />
          <button className="call-overlay-collapse" onClick={minimized ? restore : minimize}>
            <ChevronDown size={15} className={minimized ? "rotated" : ""} />
            {minimized ? "Abrir" : "Minimizar"}
          </button>
        </footer>
      </div>
    </>
  );
}

export function VoiceDock() {
  const phase = useVoiceStore((state) => state.phase);
  const conversation = useVoiceStore((state) => state.conversation);
  const participants = useVoiceStore((state) => state.participants);
  const startedAt = useVoiceStore((state) => state.startedAt);
  const micEnabled = useVoiceStore((state) => state.micEnabled);
  const activeChannelId = useChatStore((state) => state.activeChannelId);
  const activeDmId = useChatStore((state) => state.activeDmId);
  const servers = useChatStore((state) => state.servers);
  const selectChannel = useChatStore((state) => state.selectChannel);
  const elapsed = useCallTimer(phase === "active" ? startedAt : null);

  if (
    phase !== "active" ||
    !conversation ||
    !conversation.voiceChannel ||
    (activeChannelId === conversation.id && !activeDmId)
  ) {
    return null;
  }

  const server = servers.find((item) =>
    item.channels.some((channel) => channel.id === conversation.id),
  );
  const remoteCount = Object.keys(participants).length;

  return (
    <div className="voice-dock">
      <button
        className="voice-dock-main"
        onClick={() => void selectChannel(conversation.id)}
      >
        <span className="voice-dock-icon">
          <span className="voice-dock-wave" />
        </span>
        <span className="voice-dock-copy">
          <strong>{conversation.name}</strong>
          <span>
            {elapsed} · {server?.name ?? "Canal de voz"} · {remoteCount + 1} conectados
          </span>
        </span>
      </button>
      <div className="voice-dock-actions">
        <button
          className={cn("icon-btn", !micEnabled && "danger")}
          onClick={() => useVoiceStore.getState().toggleMic()}
          aria-label="Micrófono"
        >
          {micEnabled ? <Mic size={16} /> : <MicOff size={16} />}
        </button>
        <button
          className="icon-btn"
          onClick={() => void selectChannel(conversation.id)}
          aria-label="Abrir canal de voz"
        >
          <Maximize2 size={16} />
        </button>
        <button
          className="icon-btn danger"
          onClick={() => useVoiceStore.getState().leaveCall()}
          aria-label="Desconectar"
        >
          <PhoneOff size={16} />
        </button>
      </div>
    </div>
  );
}
