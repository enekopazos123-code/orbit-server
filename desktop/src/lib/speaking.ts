import { useEffect, useState } from "react";

let sharedContext: AudioContext | null = null;

function getContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!sharedContext) {
    const AudioContextClass =
      window.AudioContext ??
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return null;
    sharedContext = new AudioContextClass();
  }
  if (sharedContext.state === "suspended") {
    sharedContext.resume().catch(() => undefined);
  }
  return sharedContext;
}

export function useSpeaking(stream: MediaStream | null, enabled = true): boolean {
  const [speaking, setSpeaking] = useState(false);

  useEffect(() => {
    if (!stream || !enabled || stream.getAudioTracks().length === 0) {
      setSpeaking(false);
      return;
    }

    const context = getContext();
    if (!context) return;

    let source: MediaStreamAudioSourceNode;
    try {
      source = context.createMediaStreamSource(stream);
    } catch {
      return;
    }
    const analyser = context.createAnalyser();
    analyser.fftSize = 512;
    analyser.smoothingTimeConstant = 0.4;
    source.connect(analyser);
    const data = new Float32Array(analyser.fftSize);

    let above = 0;
    let below = 0;
    let current = false;

    const interval = window.setInterval(() => {
      analyser.getFloatTimeDomainData(data);
      let sum = 0;
      for (const value of data) sum += value * value;
      const rms = Math.sqrt(sum / data.length);

      if (rms > 0.028) {
        above += 1;
        below = 0;
      } else if (rms < 0.012) {
        below += 1;
        above = 0;
      }

      if (!current && above >= 2) {
        current = true;
        setSpeaking(true);
      } else if (current && below >= 4) {
        current = false;
        setSpeaking(false);
      }
    }, 140);

    return () => {
      window.clearInterval(interval);
      try {
        source.disconnect();
        analyser.disconnect();
      } catch {
        // Ignorado.
      }
      setSpeaking(false);
    };
  }, [stream, enabled]);

  return speaking;
}
