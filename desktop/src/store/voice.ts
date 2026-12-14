import { create } from "zustand";
import type { Socket } from "socket.io-client";
import {
  playCallConnectedSound,
  playCallLeftSound,
  startRingtone,
} from "../lib/sound";
import { getSocket } from "../lib/socket";
import { getErrorMessage } from "../lib/utils";
import type {
  CallConversation,
  IceServerConfig,
  User,
} from "../types";
import { useChatStore } from "./chat";
import { useUiStore } from "./ui";

type CallPhase = "idle" | "joining" | "active";
type CallKind = "voice" | "video";

interface MediaState {
  micEnabled: boolean;
  cameraEnabled: boolean;
  screenSharing: boolean;
}

interface RemoteParticipant {
  socketId: string;
  userId: string;
  user: User;
  state: MediaState;
  connectionState: "waiting" | "connecting" | "connected" | "failed";
}

interface IncomingCall {
  callKey: string;
  conversation: CallConversation;
  from: User;
  kind: CallKind;
}

interface VoiceState {
  phase: CallPhase;
  callKey: string | null;
  conversation: CallConversation | null;
  selfUser: User | null;
  participants: Record<string, RemoteParticipant>;
  remoteStreams: Record<string, MediaStream>;
  localStream: MediaStream | null;
  cameraStream: MediaStream | null;
  screenStream: MediaStream | null;
  micEnabled: boolean;
  cameraEnabled: boolean;
  screenSharing: boolean;
  iceServers: RTCIceServer[];
  incoming: IncomingCall | null;
  minimized: boolean;
  startedAt: number | null;
  error: string | null;

  joinCall: (conversation: CallConversation, kind: CallKind) => Promise<void>;
  leaveCall: () => void;
  toggleMic: () => void;
  toggleCamera: () => Promise<void>;
  toggleScreenShare: () => Promise<void>;
  acceptIncoming: () => Promise<void>;
  declineIncoming: () => void;
  minimizeCall: () => void;
  restoreCall: () => void;
  attachSocket: (socket: Socket) => () => void;
  reset: () => void;
}

const voiceInitial = {
  phase: "idle" as CallPhase,
  callKey: null as string | null,
  conversation: null as CallConversation | null,
  selfUser: null as User | null,
  participants: {} as Record<string, RemoteParticipant>,
  remoteStreams: {} as Record<string, MediaStream>,
  localStream: null as MediaStream | null,
  cameraStream: null as MediaStream | null,
  screenStream: null as MediaStream | null,
  micEnabled: false,
  cameraEnabled: false,
  screenSharing: false,
  iceServers: [] as RTCIceServer[],
  incoming: null as IncomingCall | null,
  minimized: false,
  startedAt: null as number | null,
  error: null as string | null,
};

const peers = new Map<string, RTCPeerConnection>();
const videoSenders = new Map<string, RTCRtpSender>();
const pendingCandidates = new Map<string, RTCIceCandidateInit[]>();
let stopRingtone: (() => void) | null = null;

function stopAllTracks(stream: MediaStream | null): void {
  stream?.getTracks().forEach((track) => {
    try {
      track.stop();
    } catch {
      // Ignorado.
    }
  });
}

function outgoingVideoTrack(): MediaStreamTrack | null {
  const state = useVoiceStore.getState();
  if (state.screenSharing) return state.screenStream?.getVideoTracks()[0] ?? null;
  if (state.cameraEnabled) return state.cameraStream?.getVideoTracks()[0] ?? null;
  return null;
}

async function replaceOutgoingVideo(track: MediaStreamTrack | null): Promise<void> {
  for (const sender of videoSenders.values()) {
    try {
      await sender.replaceTrack(track);
    } catch {
      // Algunos navegadores pueden rechazar la sustitución si la conexión se cerró.
    }
  }
}

function emitCallState(): void {
  const state = useVoiceStore.getState();
  getSocket()?.emit("call:state", {
    callKey: state.callKey,
    state: {
      micEnabled: state.micEnabled,
      cameraEnabled: state.cameraEnabled,
      screenSharing: state.screenSharing,
    },
  });
}

function closePeer(socketId: string): void {
  const pc = peers.get(socketId);
  if (pc) {
    pc.onicecandidate = null;
    pc.ontrack = null;
    pc.onconnectionstatechange = null;
    pc.close();
  }
  peers.delete(socketId);
  videoSenders.delete(socketId);
  pendingCandidates.delete(socketId);
}

function closeAllPeers(): void {
  for (const socketId of [...peers.keys()]) closePeer(socketId);
}

function clearRingtone(): void {
  stopRingtone?.();
  stopRingtone = null;
}

function addTrackToRemoteStream(socketId: string, track: MediaStreamTrack): void {
  const state = useVoiceStore.getState();
  const existing = state.remoteStreams[socketId] ?? new MediaStream();
  if (!existing.getTracks().some((item) => item.id === track.id)) {
    existing.addTrack(track);
  }
  useVoiceStore.setState({
    remoteStreams: { ...state.remoteStreams, [socketId]: existing },
  });
}

function setupPeer(socketId: string, pc: RTCPeerConnection): void {
  pc.onicecandidate = (event) => {
    if (!event.candidate) return;
    getSocket()?.emit("call:signal", {
      targetSocketId: socketId,
      data: { candidate: event.candidate.toJSON() },
    });
  };

  pc.ontrack = (event) => {
    addTrackToRemoteStream(socketId, event.track);
  };

  pc.onconnectionstatechange = () => {
    const connectionState =
      pc.connectionState === "connected"
        ? "connected"
        : pc.connectionState === "failed"
          ? "failed"
          : pc.connectionState === "connecting"
            ? "connecting"
            : "waiting";
    useVoiceStore.setState((state) => {
      const participant = state.participants[socketId];
      if (!participant) return {};
      return {
        participants: {
          ...state.participants,
          [socketId]: { ...participant, connectionState },
        },
      };
    });
  };
}

async function flushCandidates(pc: RTCPeerConnection, socketId: string): Promise<void> {
  const candidates = pendingCandidates.get(socketId) ?? [];
  pendingCandidates.delete(socketId);
  for (const candidate of candidates) {
    try {
      await pc.addIceCandidate(candidate);
    } catch {
      // Candidato tardío o duplicado.
    }
  }
}

async function createOffererPeer(socketId: string): Promise<void> {
  if (peers.has(socketId)) return;
  const state = useVoiceStore.getState();
  const socket = getSocket();
  if (!socket?.connected) return;

  const pc = new RTCPeerConnection({ iceServers: state.iceServers });
  peers.set(socketId, pc);
  setupPeer(socketId, pc);

  const audioTrack = state.localStream?.getAudioTracks()[0];
  if (audioTrack && state.localStream) {
    pc.addTrack(audioTrack, state.localStream);
  }

  const videoTransceiver = pc.addTransceiver("video", { direction: "sendrecv" });
  videoSenders.set(socketId, videoTransceiver.sender);
  const outgoing = outgoingVideoTrack();
  if (outgoing) await videoTransceiver.sender.replaceTrack(outgoing);

  try {
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    socket.emit("call:signal", {
      targetSocketId: socketId,
      data: { description: pc.localDescription?.toJSON() },
    });
  } catch (error) {
    console.warn("[orbit] No se pudo crear la oferta WebRTC", error);
    useUiStore.getState().toast({
      kind: "error",
      title: "Problema con la llamada",
      description: "No se pudo iniciar el canal de audio con uno de los participantes.",
    });
  }
}

async function handleOffer(
  socketId: string,
  description: RTCSessionDescriptionInit,
): Promise<void> {
  const state = useVoiceStore.getState();
  let pc = peers.get(socketId);
  if (!pc) {
    pc = new RTCPeerConnection({ iceServers: state.iceServers });
    peers.set(socketId, pc);
    setupPeer(socketId, pc);
  }

  await pc.setRemoteDescription(description);

  const audioTrack = state.localStream?.getAudioTracks()[0];
  for (const transceiver of pc.getTransceivers()) {
    if (transceiver.receiver.track.kind === "audio" && audioTrack) {
      try {
        await transceiver.sender.replaceTrack(audioTrack);
        transceiver.direction = "sendrecv";
      } catch {
        // Ignorado.
      }
    }
    if (transceiver.receiver.track.kind === "video") {
      videoSenders.set(socketId, transceiver.sender);
      const outgoing = outgoingVideoTrack();
      try {
        await transceiver.sender.replaceTrack(outgoing);
        transceiver.direction = "sendrecv";
      } catch {
        // Ignorado.
      }
    }
  }

  await flushCandidates(pc, socketId);
  const answer = await pc.createAnswer();
  await pc.setLocalDescription(answer);
  getSocket()?.emit("call:signal", {
    targetSocketId: socketId,
    data: { description: pc.localDescription?.toJSON() },
  });
}

async function handleAnswer(description: RTCSessionDescriptionInit): Promise<void> {
  // La respuesta se aplica al peer correcto desde el manejador de señal.
  void description;
}

async function teardownLocal(options: { emitLeave: boolean; toast?: string }): Promise<void> {
  const state = useVoiceStore.getState();
  const socket = getSocket();
  if (options.emitLeave && socket?.connected) {
    socket.emit("call:leave");
  }

  clearRingtone();
  closeAllPeers();
  stopAllTracks(state.localStream);
  stopAllTracks(state.cameraStream);
  stopAllTracks(state.screenStream);

  useVoiceStore.setState({
    ...voiceInitial,
    incoming: null,
    selfUser: null,
  });

  if (state.phase === "active") {
    playCallLeftSound();
  }
  if (options.toast) {
    useUiStore.getState().toast({
      kind: "info",
      title: options.toast,
    });
  }
}

async function requestAudio(): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error("Este dispositivo no soporta acceso al micrófono.");
  }
  return navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
    video: false,
  });
}

async function requestCamera(): Promise<MediaStream | null> {
  try {
    return await navigator.mediaDevices.getUserMedia({
      video: {
        width: { ideal: 1280 },
        height: { ideal: 720 },
        frameRate: { ideal: 30, max: 60 },
        facingMode: "user",
      },
      audio: false,
    });
  } catch {
    return null;
  }
}

function normaliseConversation(input: CallConversation): CallConversation {
  return { ...input, voiceChannel: Boolean(input.voiceChannel) };
}

export const useVoiceStore = create<VoiceState>((set, get) => ({
  ...voiceInitial,

  joinCall: async (conversation, kind) => {
    const current = get();
    if (current.phase !== "idle") {
      await teardownLocal({ emitLeave: true });
    }
    const socket = getSocket();
    if (!socket?.connected) {
      useUiStore.getState().toast({
        kind: "error",
        title: "Sin conexión",
        description: "No puedes iniciar una llamada sin conexión al servidor.",
      });
      return;
    }

    const selfUser = useChatStore.getState().currentUser;
    if (!selfUser) return;

    set({
      phase: "joining",
      conversation: normaliseConversation(conversation),
      selfUser,
      participants: {},
      remoteStreams: {},
      error: null,
      minimized: false,
      incoming: null,
    });

    let localStream: MediaStream;
    try {
      localStream = await requestAudio();
    } catch (error) {
      set({ ...voiceInitial });
      useUiStore.getState().toast({
        kind: "error",
        title: "No se pudo acceder al micrófono",
        description:
          error instanceof Error
            ? error.message
            : "Revisa los permisos del micrófono en Windows.",
      });
      return;
    }

    let cameraStream: MediaStream | null = null;
    if (kind === "video") {
      cameraStream = await requestCamera();
      if (!cameraStream) {
        useUiStore.getState().toast({
          kind: "info",
          title: "Cámara no disponible",
          description: "Continuamos con la llamada de voz.",
        });
      }
    }

    set({
      localStream,
      cameraStream,
      micEnabled: localStream.getAudioTracks().length > 0,
      cameraEnabled: Boolean(cameraStream?.getVideoTracks().length),
    });

    const iceServers: RTCIceServer[] = (current.iceServers.length > 0
      ? current.iceServers
      : []) as RTCIceServer[];

    const response = await new Promise<
      | {
          ok: true;
          callKey: string;
          participants: Array<{
            socketId: string;
            userId: string;
            user: User;
            state: MediaState;
          }>;
          iceServers: IceServerConfig[];
        }
      | { ok: false; error: string }
    >((resolve) => {
      const timeout = window.setTimeout(() => {
        resolve({ ok: false, error: "La llamada no respondió a tiempo." });
      }, 15_000);

      socket.emit(
        "call:join",
        {
          type: conversation.type,
          conversationId: conversation.id,
          kind,
          state: {
            micEnabled: localStream.getAudioTracks().length > 0,
            cameraEnabled: Boolean(cameraStream?.getVideoTracks().length),
            screenSharing: false,
          },
        },
        (result: unknown) => {
          window.clearTimeout(timeout);
          resolve(result as never);
        },
      );
    });

    if (!response.ok) {
      stopAllTracks(localStream);
      stopAllTracks(cameraStream);
      set({ ...voiceInitial });
      useUiStore.getState().toast({
        kind: "error",
        title: "No se pudo iniciar la llamada",
        description: response.error,
      });
      return;
    }

    const participants: Record<string, RemoteParticipant> = {};
    for (const peer of response.participants) {
      participants[peer.socketId] = {
        socketId: peer.socketId,
        userId: peer.userId,
        user: peer.user,
        state: peer.state,
        connectionState: "waiting",
      };
    }

    const rtcIceServers = (response.iceServers ?? []).map((server) => ({
      urls: server.urls,
      username: server.username,
      credential: server.credential,
    })) as RTCIceServer[];

    set({
      phase: "active",
      callKey: response.callKey,
      iceServers: rtcIceServers,
      participants,
      startedAt: Date.now(),
    });

    playCallConnectedSound();

    for (const peer of response.participants) {
      void createOffererPeer(peer.socketId);
    }
  },

  leaveCall: () => {
    void teardownLocal({ emitLeave: true });
  },

  toggleMic: () => {
    const state = get();
    const track = state.localStream?.getAudioTracks()[0];
    if (!track) return;
    track.enabled = !state.micEnabled;
    set({ micEnabled: !state.micEnabled });
    emitCallState();
  },

  toggleCamera: async () => {
    const state = get();
    if (state.cameraEnabled) {
      stopAllTracks(state.cameraStream);
      set({ cameraStream: null, cameraEnabled: false });
      if (!state.screenSharing) await replaceOutgoingVideo(null);
      emitCallState();
      return;
    }

    const camera = await requestCamera();
    if (!camera) {
      useUiStore.getState().toast({
        kind: "error",
        title: "No se pudo activar la cámara",
        description: "Comprueba los permisos de la cámara en Windows.",
      });
      return;
    }
    set({ cameraStream: camera, cameraEnabled: true });
    if (!state.screenSharing) {
      await replaceOutgoingVideo(camera.getVideoTracks()[0] ?? null);
    }
    emitCallState();
  },

  toggleScreenShare: async () => {
    const state = get();
    if (state.screenSharing) {
      stopAllTracks(state.screenStream);
      set({ screenStream: null, screenSharing: false });
      const camera = state.cameraStream?.getVideoTracks()[0] ?? null;
      await replaceOutgoingVideo(camera);
      emitCallState();
      return;
    }

    if (!navigator.mediaDevices?.getDisplayMedia) {
      useUiStore.getState().toast({
        kind: "error",
        title: "Compartir pantalla no está disponible",
        description: "Este entorno no permite capturar la pantalla.",
      });
      return;
    }

    try {
      const screen = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 30 } },
        audio: false,
      });
      const track = screen.getVideoTracks()[0];
      if (track) {
        track.addEventListener("ended", () => {
          const current = get();
          if (current.screenSharing) {
            void current.toggleScreenShare();
          }
        });
      }
      set({ screenStream: screen, screenSharing: true });
      await replaceOutgoingVideo(track ?? null);
      emitCallState();
    } catch (error) {
      if (error instanceof DOMException && error.name === "NotAllowedError") return;
      useUiStore.getState().toast({
        kind: "error",
        title: "No se pudo compartir la pantalla",
        description: getErrorMessage(error),
      });
    }
  },

  acceptIncoming: async () => {
    const incoming = get().incoming;
    if (!incoming) return;
    clearRingtone();
    set({ incoming: null });
    await get().joinCall(incoming.conversation, incoming.kind);
  },

  declineIncoming: () => {
    const incoming = get().incoming;
    if (!incoming) return;
    clearRingtone();
    getSocket()?.emit("call:decline", {
      callKey: incoming.callKey,
      conversationId: incoming.conversation.id,
    });
    set({ incoming: null });
  },

  minimizeCall: () => set({ minimized: true }),
  restoreCall: () => set({ minimized: false }),

  attachSocket: (socket) => {
    const onIncoming = (payload: {
      callKey: string;
      conversation: CallConversation;
      from: User;
      kind: CallKind;
    }) => {
      const state = get();
      if (state.phase !== "idle") {
        socket.emit("call:decline", {
          callKey: payload.callKey,
          conversationId: payload.conversation.id,
        });
        useUiStore.getState().toast({
          kind: "info",
          title: "Llamada perdida",
          description: `${payload.from.displayName} intentó llamarte mientras estabas en una llamada.`,
        });
        return;
      }
      clearRingtone();
      set({
        incoming: {
          callKey: payload.callKey,
          conversation: {
            ...payload.conversation,
            voiceChannel: false,
          },
          from: payload.from,
          kind: payload.kind,
        },
      });
      stopRingtone = startRingtone();
    };

    const onPeerJoined = (payload: {
      peer: {
        socketId: string;
        userId: string;
        user: User;
        state: MediaState;
      };
    }) => {
      set((state) => ({
        participants: {
          ...state.participants,
          [payload.peer.socketId]: {
            ...payload.peer,
            connectionState: "waiting",
          },
        },
      }));
    };

    const onPeerLeft = (payload: { socketId: string }) => {
      closePeer(payload.socketId);
      set((state) => {
        const participants = { ...state.participants };
        const remoteStreams = { ...state.remoteStreams };
        delete participants[payload.socketId];
        delete remoteStreams[payload.socketId];
        return { participants, remoteStreams };
      });
    };

    const onPeerState = (payload: {
      socketId: string;
      state: MediaState;
    }) => {
      set((state) => {
        const participant = state.participants[payload.socketId];
        if (!participant) return {};
        return {
          participants: {
            ...state.participants,
            [payload.socketId]: { ...participant, state: payload.state },
          },
        };
      });
    };

    const onSignal = async (payload: {
      from: string;
      data?: {
        description?: RTCSessionDescriptionInit;
        candidate?: RTCIceCandidateInit;
      };
    }) => {
      const { from, data } = payload;
      if (!data || !get().participants[from]) return;

      try {
        if (data.description) {
          if (data.description.type === "offer") {
            await handleOffer(from, data.description);
          } else if (data.description.type === "answer") {
            const pc = peers.get(from);
            if (!pc) return;
            await pc.setRemoteDescription(data.description);
            await flushCandidates(pc, from);
          }
          return;
        }

        if (data.candidate) {
          const pc = peers.get(from);
          if (pc?.remoteDescription) {
            await pc.addIceCandidate(data.candidate).catch(() => undefined);
          } else {
            const queue = pendingCandidates.get(from) ?? [];
            queue.push(data.candidate);
            pendingCandidates.set(from, queue);
          }
        }
      } catch (error) {
        console.warn("[orbit] Señal WebRTC no aplicada", error);
      }
    };

    const onDeclined = (payload: {
      callKey: string;
      by: User;
    }) => {
      if (get().callKey !== payload.callKey) return;
      void teardownLocal({
        emitLeave: true,
        toast: `${payload.by.displayName} ha rechazado la llamada.`,
      });
    };

    const onAccepted = (payload: { callKey: string }) => {
      if (get().incoming?.callKey === payload.callKey) {
        clearRingtone();
        set({ incoming: null });
      }
    };

    const onEnded = (payload: {
      callKey: string;
      conversationId: string;
    }) => {
      if (get().incoming?.callKey === payload.callKey) {
        clearRingtone();
        set({ incoming: null });
      }
      if (get().callKey === payload.callKey) {
        void teardownLocal({
          emitLeave: false,
          toast: "La llamada ha terminado.",
        });
      }
    };

    const onDisconnect = () => {
      if (get().phase !== "idle") {
        void teardownLocal({
          emitLeave: false,
          toast: "Llamada finalizada: se perdió la conexión.",
        });
      }
      clearRingtone();
      set({ incoming: null });
    };

    socket.on("call:incoming", onIncoming);
    socket.on("call:peer-joined", onPeerJoined);
    socket.on("call:peer-left", onPeerLeft);
    socket.on("call:peer-state", onPeerState);
    socket.on("call:signal", onSignal);
    socket.on("call:declined", onDeclined);
    socket.on("call:accepted", onAccepted);
    socket.on("call:ended", onEnded);
    socket.on("disconnect", onDisconnect);

    return () => {
      socket.off("call:incoming", onIncoming);
      socket.off("call:peer-joined", onPeerJoined);
      socket.off("call:peer-left", onPeerLeft);
      socket.off("call:peer-state", onPeerState);
      socket.off("call:signal", onSignal);
      socket.off("call:declined", onDeclined);
      socket.off("call:accepted", onAccepted);
      socket.off("call:ended", onEnded);
      socket.off("disconnect", onDisconnect);
    };
  },

  reset: () => {
    clearRingtone();
    closeAllPeers();
    const state = get();
    stopAllTracks(state.localStream);
    stopAllTracks(state.cameraStream);
    stopAllTracks(state.screenStream);
    set({ ...voiceInitial });
  },
}));
