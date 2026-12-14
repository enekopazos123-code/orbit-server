import { Compass, Plus } from "lucide-react";
import { useChatStore } from "../../store/chat";
import { useUiStore } from "../../store/ui";
import { cn } from "../../lib/utils";
import { OrbitMark } from "../ui/Brand";
import { ServerIcon } from "../ui/Avatar";

export function ServerRail() {
  const servers = useChatStore((state) => state.servers);
  const dms = useChatStore((state) => state.dms);
  const activeServerId = useChatStore((state) => state.activeServerId);
  const activeDmId = useChatStore((state) => state.activeDmId);
  const selectServer = useChatStore((state) => state.selectServer);
  const goHome = useChatStore((state) => state.goHome);
  const openModal = useUiStore((state) => state.openModal);

  const homeUnread = dms.reduce((total, dm) => total + dm.unread, 0);
  const homeActive = !activeServerId;

  return (
    <aside className="server-rail" aria-label="Servidores">
      <div className="rail-scroll">
        <button
          className={cn("rail-home", homeActive && "active")}
          onClick={goHome}
          data-tooltip="Inicio · Mensajes directos"
          aria-label="Inicio y mensajes directos"
        >
          <OrbitMark size={48} />
          {homeUnread > 0 && <span className="rail-unread" />}
        </button>

        <div className="rail-divider" />

        <div className="rail-servers">
          {servers.map((server) => {
            const active = activeServerId === server.id && !activeDmId;
            return (
              <div className="rail-server-wrap" key={server.id}>
                <span className={cn("rail-pill", active && "active")} />
                <button
                  className={cn("rail-server", active && "active")}
                  onClick={() => void selectServer(server.id)}
                  data-tooltip={server.name}
                  aria-label={server.name}
                >
                  <ServerIcon server={server} size={48} active={active} />
                  {server.unread > 0 && <span className="rail-unread" />}
                </button>
              </div>
            );
          })}

          <button
            className="rail-action"
            onClick={() => openModal({ type: "create-server" })}
            data-tooltip="Crear un servidor"
            aria-label="Crear un servidor"
          >
            <Plus size={21} />
          </button>
          <button
            className="rail-action"
            onClick={() => openModal({ type: "join-server" })}
            data-tooltip="Unirme con una invitación"
            aria-label="Unirme con una invitación"
          >
            <Compass size={20} />
          </button>
        </div>
      </div>
    </aside>
  );
}
