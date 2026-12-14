import { useEffect, useRef } from "react";
import { MicOff, MonitorUp, Signal, SignalHigh, SignalLow } from "lucide-react";
import { useSpeaking } from "../../lib/speaking";
import { cn } from "../../lib/utils";
import type { User } from "../../types";
import { Avatar } from "../ui/Avatar";

export interface CallTileParticipant {
  id: string;
  user: Pick<User, "id" | "displayName" | "username" | "avatarUrl"> | null;
  name?: string;
  stream: MediaStream | null;
  micEnabled: boolean;
  cameraEnabled: boolean;
  screenSharing: boolean;
  connectionState?: "waiting" | "connecting" | "connected" | "failed";
  isSelf?: boolean;
}

function ConnectionIcon({ state }: { state: CallTileParticipant["connectionState"] }) {
  if (!state || state === "connected") return <SignalHigh size={13} />;
  if (state === "connecting" || state === "waiting") return <Signal size={13} />;
  return <SignalLow size={13} className="danger-text" />;
}

export function CallParticipant({
  participant,
  wide = false,
}: {
  participant: CallTileParticipant;
  wide?: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const speaking = useSpeaking(
    participant.isSelf ? null : participant.stream,
    participant.micEnabled,
  );
  const localSpeaking = useSpeaking(
    participant.isSelf ? participant.stream : null,
    participant.micEnabled,
  );
  const isSpeaking = participant.isSelf ? localSpeaking : speaking;
  const videoTrack = participant.stream?.getVideoTracks()[0];
  const hasVideo = Boolean(
    videoTrack && (participant.cameraEnabled || participant.screenSharing),
  );

  useEffect(() => {
    const node = videoRef.current;
    if (!node) return;
    if (node.srcObject !== participant.stream) {
      node.srcObject = participant.stream;
    }
    if (participant.stream) {
      node.play().catch(() => undefined);
    }
  }, [participant.stream]);

  const name = participant.user?.displayName ?? participant.name ?? "Invitado";

  return (
    <div
      className={cn(
        "call-tile",
        hasVideo && "has-video",
        isSpeaking && "is-speaking",
        participant.screenSharing && "is-sharing",
        wide && "call-tile-wide",
        participant.connectionState === "failed" && "is-failed",
      )}
    >
      <video
        ref={videoRef}
        className={cn("call-tile-video", hasVideo && "visible")}
        autoPlay
        playsInline
        muted
      />
      {!hasVideo && (
        <div className="call-tile-placeholder">
          <span className={cn("call-tile-rings", isSpeaking && "active")} aria-hidden="true" />
          {participant.user ? (
            <Avatar
              user={participant.user}
              size={wide ? 104 : 76}
              className="call-tile-avatar"
            />
          ) : (
            <span className="call-tile-initial">{name.slice(0, 1).toUpperCase()}</span>
          )}
          <span className="call-tile-name-muted">{name}</span>
        </div>
      )}

      <div className="call-tile-top">
        {isSpeaking && (
          <span className="call-speaking-badge">
            <span className="call-speaking-bar" />
            <span className="call-speaking-bar" />
            <span className="call-speaking-bar" />
          </span>
        )}
        {!participant.isSelf && participant.connectionState && (
          <span
            className={cn(
              "call-connection",
              participant.connectionState === "connected" && "ok",
            )}
            title={`Conexión: ${participant.connectionState}`}
          >
            <ConnectionIcon state={participant.connectionState} />
          </span>
        )}
      </div>

      <div className="call-tile-footer">
        <span className="call-tile-name">
          {name}
          {participant.isSelf && <span className="call-tile-you">Tú</span>}
        </span>
        <span className="call-tile-badges">
          {participant.screenSharing && (
            <span className="call-tile-badge" title="Compartiendo pantalla">
              <MonitorUp size={13} />
            </span>
          )}
          {!participant.micEnabled && (
            <span className="call-tile-badge muted" title="Micrófono silenciado">
              <MicOff size={13} />
            </span>
          )}
        </span>
      </div>
    </div>
  );
}
