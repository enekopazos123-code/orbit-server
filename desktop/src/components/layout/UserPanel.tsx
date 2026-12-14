import { LogOut, Mic, MicOff, Settings } from "lucide-react";
import { useAuthStore } from "../../store/auth";
import { useChatStore } from "../../store/chat";
import { useVoiceStore } from "../../store/voice";
import { useUiStore } from "../../store/ui";
import { cn, presenceStatus, statusLabel } from "../../lib/utils";
import { Avatar } from "../ui/Avatar";

export function UserPanel() {
  const authUser = useChatStore((state) => state.currentUser);
  const logout = useAuthStore((state) => state.logout);
  const online = useChatStore((state) => state.online);
  const openModal = useUiStore((state) => state.openModal);
  const toast = useUiStore((state) => state.toast);
  const micEnabled = useVoiceStore((state) => state.micEnabled);
  const callPhase = useVoiceStore((state) => state.phase);
  const toggleMic = useVoiceStore((state) => state.toggleMic);

  if (!authUser) return null;
  const status = presenceStatus(authUser, online);
  const inCall = callPhase !== "idle";

  return (
    <div className="user-panel">
      <button
        className="user-panel-profile"
        onClick={() => openModal({ type: "settings", tab: "profile" })}
        data-tooltip="Ajustes de perfil"
        data-tooltip-pos="top"
      >
        <Avatar user={authUser} size={34} status={status} showStatus />
        <span className="user-panel-copy">
          <strong>{authUser.displayName}</strong>
          <span>{authUser.customStatus || statusLabel(status)}</span>
        </span>
      </button>

      <div className="user-panel-actions">
        <button
          className={cn("icon-btn", inCall && !micEnabled && "danger")}
          onClick={() => {
            if (!inCall) {
              toast({
                kind: "info",
                title: "Micrófono",
                description: "El micrófono se activa al entrar en una llamada o canal de voz.",
              });
              return;
            }
            toggleMic();
          }}
          data-tooltip={inCall ? (micEnabled ? "Silenciar micrófono" : "Activar micrófono") : "Micrófono"}
          data-tooltip-pos="top"
          aria-label="Micrófono"
        >
          {inCall && !micEnabled ? <MicOff size={17} /> : <Mic size={17} />}
        </button>
        <button
          className="icon-btn"
          onClick={() => openModal({ type: "settings", tab: "profile" })}
          data-tooltip="Ajustes"
          data-tooltip-pos="top"
          aria-label="Ajustes"
        >
          <Settings size={17} />
        </button>
        <button
          className="icon-btn"
          onClick={logout}
          data-tooltip="Cerrar sesión"
          data-tooltip-pos="top"
          aria-label="Cerrar sesión"
        >
          <LogOut size={17} />
        </button>
      </div>
    </div>
  );
}
