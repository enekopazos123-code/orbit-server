import { Mic, MicOff, MonitorUp, PhoneOff, Video, VideoOff } from "lucide-react";
import { useVoiceStore } from "../../store/voice";
import { cn } from "../../lib/utils";

export function CallControls({
  compact = false,
  showLabels = false,
}: {
  compact?: boolean;
  showLabels?: boolean;
}) {
  const micEnabled = useVoiceStore((state) => state.micEnabled);
  const cameraEnabled = useVoiceStore((state) => state.cameraEnabled);
  const screenSharing = useVoiceStore((state) => state.screenSharing);
  const toggleMic = useVoiceStore((state) => state.toggleMic);
  const toggleCamera = useVoiceStore((state) => state.toggleCamera);
  const toggleScreenShare = useVoiceStore((state) => state.toggleScreenShare);
  const leaveCall = useVoiceStore((state) => state.leaveCall);

  return (
    <div className={cn("call-controls", compact && "compact")}>
      <button
        className={cn("call-control", !micEnabled && "control-danger")}
        onClick={toggleMic}
        aria-label={micEnabled ? "Silenciar micrófono" : "Activar micrófono"}
      >
        {micEnabled ? <Mic size={20} /> : <MicOff size={20} />}
        {showLabels && <span>{micEnabled ? "Silenciar" : "Activar micrófono"}</span>}
      </button>

      <button
        className={cn("call-control", cameraEnabled && "control-active")}
        onClick={() => void toggleCamera()}
        aria-label={cameraEnabled ? "Apagar cámara" : "Encender cámara"}
      >
        {cameraEnabled ? <Video size={20} /> : <VideoOff size={20} />}
        {showLabels && <span>{cameraEnabled ? "Apagar cámara" : "Cámara"}</span>}
      </button>

      <button
        className={cn("call-control", screenSharing && "control-active")}
        onClick={() => void toggleScreenShare()}
        aria-label={screenSharing ? "Dejar de compartir pantalla" : "Compartir pantalla"}
      >
        <MonitorUp size={20} />
        {showLabels && <span>{screenSharing ? "Dejar de compartir" : "Pantalla"}</span>}
      </button>

      <button
        className="call-control control-leave"
        onClick={leaveCall}
        aria-label="Colgar"
      >
        <PhoneOff size={20} />
        {showLabels && <span>Salir</span>}
      </button>
    </div>
  );
}
