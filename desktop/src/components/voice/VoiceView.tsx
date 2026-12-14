import { useEffect, useState } from "react";
import {
  Headphones,
  Mic,
  MicOff,
  MonitorUp,
  Radio,
  Users,
  Volume2,
} from "lucide-react";
import { useChatStore } from "../../store/chat";
import { useVoiceStore } from "../../store/voice";
import { useUiStore } from "../../store/ui";
import { cn, fallbackCopy, formatDuration } from "../../lib/utils";
import { Avatar } from "../ui/Avatar";
import { Spinner } from "../ui/Spinner";
import { CallControls } from "./CallControls";
import { CallParticipant } from "./CallParticipant";

function useElapsed(startedAt: number | null): string {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!startedAt) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [startedAt]);
  if (!startedAt) return "00:00";
  return formatDuration((now - startedAt) / 1000);
}

function VoiceOrb() {
  return (
    <div className="voice-orb" aria-hidden="true">
      <span className="voice-orb-ring voice-orb-ring-one" />
      <span className="voice-orb-ring voice-orb-ring-two" />
      <span className="voice-orb-ring voice-orb-ring-three" />
      <span className="voice-orb-core">
        <Volume2 size={30} />
      </span>
    </div>
  );
}

export function VoiceView() {
  const activeChannelId = useChatStore((state) => state.activeChannelId);
  const servers = useChatStore((state) => state.servers);
  const voiceStates = useChatStore((state) => state.voiceStates);
  const currentUser = useChatStore((state) => state.currentUser);
  const toast = useUiStore((state) => state.toast);

  const phase = useVoiceStore((state) => state.phase);
  const conversation = useVoiceStore((state) => state.conversation);
  const participants = useVoiceStore((state) => state.participants);
  const remoteStreams = useVoiceStore((state) => state.remoteStreams);
  const localStream = useVoiceStore((state) => state.localStream);
  const cameraStream = useVoiceStore((state) => state.cameraStream);
  const screenStream = useVoiceStore((state) => state.screenStream);
  const micEnabled = useVoiceStore((state) => state.micEnabled);
  const cameraEnabled = useVoiceStore((state) => state.cameraEnabled);
  const screenSharing = useVoiceStore((state) => state.screenSharing);
  const startedAt = useVoiceStore((state) => state.startedAt);
  const joinCall = useVoiceStore((state) => state.joinCall);
  const leaveCall = useVoiceStore((state) => state.leaveCall);
  const elapsed = useElapsed(phase === "active" ? startedAt : null);

  const server = servers.find((item) =>
    item.channels.some((channel) => channel.id === activeChannelId),
  );
  const channel = server?.channels.find((item) => item.id === activeChannelId);

  if (!channel || !server) return null;
  if (channel.type !== "voice") return null;

  const joined = phase === "active" && conversation?.id === channel.id;
  const joining = phase === "joining" && conversation?.id === channel.id;
  const lobbyParticipants = joined ? [] : (voiceStates[channel.id] ?? []);

  const join = () => {
    void joinCall(
      {
        type: "channel",
        id: channel.id,
        name: channel.name,
        subtitle: server.name,
        avatarUrl: null,
        voiceChannel: true,
      },
      "voice",
    );
  };

  const copyInvite = async () => {
    try {
      await fallbackCopy(`Canal de voz «${channel.name}» en Orbit`);
      toast({ kind: "success", title: "Canal listo para compartir" });
    } catch {
      // Ignorado.
    }
  };

  const remoteList = Object.values(participants);
  const selfStream = screenSharing ? screenStream : cameraEnabled ? cameraStream : localStream;

  return (
    <section className="voice-view">
      <div className="voice-aurora" aria-hidden="true" />
      <header className="voice-header">
        <div>
          <span className="eyebrow-mini">
            <Radio size={13} />
            Canal de voz · {server.name}
          </span>
          <h1>{channel.name}</h1>
        </div>
        {joined ? (
          <div className="voice-live-pill">
            <span className="voice-live-dot" />
            En directo · {elapsed}
          </div>
        ) : (
          <div className="voice-lobby-pill">
            <Users size={14} />
            {lobbyParticipants.length}{" "}
            {lobbyParticipants.length === 1 ? "persona" : "personas"}
          </div>
        )}
      </header>

      {!joined ? (
        <div className="voice-lobby">
          <div className="voice-lobby-hero">
            <VoiceOrb />
            <div className="voice-lobby-copy">
              <h2>
                {lobbyParticipants.length > 0
                  ? `Hay ${lobbyParticipants.length === 1 ? "alguien" : `${lobbyParticipants.length} personas`} en este canal`
                  : "Un canal de voz solo para tu gente"}
              </h2>
              <p>
                Entra para hablar, activar la cámara o compartir tu pantalla.
                Hasta 8 personas por llamada.
              </p>
              <div className="voice-lobby-actions">
                <button className="btn btn-primary btn-lg" onClick={join} disabled={joining}>
                  {joining ? <Spinner size={18} /> : <Headphones size={18} />}
                  {joining ? "Conectando…" : "Entrar al canal"}
                </button>
                <button className="btn btn-ghost" onClick={() => void copyInvite()}>
                  Invitar a alguien
                </button>
              </div>
              <div className="voice-lobby-notes">
                <span>
                  <Mic size={14} /> Micrófono con cancelación de eco
                </span>
                <span>
                  <MonitorUp size={14} /> Pantalla en directo
                </span>
              </div>
            </div>
          </div>

          {lobbyParticipants.length > 0 && (
            <div className="voice-lobby-participants">
              {lobbyParticipants.map((participant) => (
                <div className="voice-lobby-person" key={participant.userId}>
                  <Avatar user={participant.user} size={44} />
                  <span className="voice-lobby-person-copy">
                    <strong>{participant.user.displayName}</strong>
                    <span>
                      {participant.state.screenSharing
                        ? "Compartiendo pantalla"
                        : !participant.state.micEnabled
                          ? "Micrófono silenciado"
                          : "En el canal"}
                    </span>
                  </span>
                  {!participant.state.micEnabled && <MicOff size={15} className="muted-icon" />}
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="voice-stage-wrap">
          <div
            className={cn(
              "voice-grid",
              remoteList.length === 0 && "voice-grid-solo",
              remoteList.length >= 3 && "voice-grid-many",
            )}
          >
            <CallParticipant
              participant={{
                id: currentUser?.id ?? "self",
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

          {remoteList.length === 0 && (
            <div className="voice-solo-note">
              <span className="voice-solo-pulse" />
              Estás en el canal. Esperando a que se una alguien más…
            </div>
          )}

          <div className="voice-controls-bar">
            <div className="voice-controls-info">
              <span className="voice-quality">
                <span className="quality-bars">
                  <i />
                  <i />
                  <i />
                  <i />
                </span>
                Conexión peer-to-peer
              </span>
              <span className="voice-controls-sep" />
              <span>{channel.name}</span>
            </div>
            <CallControls />
            <button className="voice-leave-text" onClick={leaveCall}>
              Desconectar
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
