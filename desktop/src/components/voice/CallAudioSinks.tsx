import { useEffect, useRef } from "react";
import { useVoiceStore } from "../../store/voice";

function RemoteAudio({ stream }: { stream: MediaStream }) {
  const ref = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (node.srcObject !== stream) node.srcObject = stream;
    node.play().catch(() => undefined);
  }, [stream]);

  return <audio ref={ref} autoPlay />;
}

export function CallAudioSinks() {
  const remoteStreams = useVoiceStore((state) => state.remoteStreams);

  return (
    <div className="call-audio-sinks" aria-hidden="true">
      {Object.entries(remoteStreams).map(([socketId, stream]) => (
        <RemoteAudio key={socketId} stream={stream} />
      ))}
    </div>
  );
}
