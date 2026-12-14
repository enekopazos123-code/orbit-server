import { useEffect } from "react";
import { useChatStore } from "../../store/chat";
import { useUiStore } from "../../store/ui";
import { ChatView } from "../chat/ChatView";
import { ModalHost } from "../modals/ModalHost";
import { CallAudioSinks } from "../voice/CallAudioSinks";
import { CallOverlay, VoiceDock } from "../voice/CallOverlay";
import { VoiceView } from "../voice/VoiceView";
import { Toasts } from "../ui/Toasts";
import { DmSidebar } from "./DmSidebar";
import { HomeView } from "./HomeView";
import { ServerRail } from "./ServerRail";
import { ServerSidebar } from "./ServerSidebar";

function useWindowTitle() {
  const dms = useChatStore((state) => state.dms);
  const servers = useChatStore((state) => state.servers);
  useEffect(() => {
    const total =
      dms.reduce((sum, dm) => sum + dm.unread, 0) +
      servers.reduce((sum, server) => sum + server.unread, 0);
    document.title = total > 0 ? `(${total}) Orbit` : "Orbit";
  }, [dms, servers]);
}

export function AppShell() {
  const activeServerId = useChatStore((state) => state.activeServerId);
  const activeChannelId = useChatStore((state) => state.activeChannelId);
  const activeDmId = useChatStore((state) => state.activeDmId);
  const servers = useChatStore((state) => state.servers);
  const openModal = useUiStore((state) => state.openModal);
  const modal = useUiStore((state) => state.modal);
  useWindowTitle();

  const activeServer = activeServerId
    ? servers.find((server) => server.id === activeServerId)
    : null;
  const activeChannel =
    activeServer && activeChannelId
      ? activeServer.channels.find((channel) => channel.id === activeChannelId)
      : null;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const mod = event.ctrlKey || event.metaKey;
      if (!mod || modal) return;
      if (event.key.toLowerCase() === "k" || event.key.toLowerCase() === "f") {
        event.preventDefault();
        openModal({ type: "search" });
      }
      if (event.shiftKey && event.key.toLowerCase() === "m") {
        event.preventDefault();
        openModal({ type: "new-dm" });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [openModal, modal]);

  const mainContent = activeDmId ? (
    <ChatView />
  ) : activeChannel?.type === "voice" ? (
    <VoiceView />
  ) : activeChannel ? (
    <ChatView />
  ) : (
    <HomeView />
  );

  return (
    <div className="app-shell">
      <ServerRail />
      <div className="app-body">
        {activeServerId ? <ServerSidebar /> : <DmSidebar />}
        <main className="app-main">{mainContent}</main>
      </div>
      <CallAudioSinks />
      <CallOverlay />
      <VoiceDock />
      <ModalHost />
      <Toasts />
    </div>
  );
}
