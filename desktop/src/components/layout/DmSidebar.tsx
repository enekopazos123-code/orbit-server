import { Plus, Search, Sparkles } from "lucide-react";
import { useChatStore } from "../../store/chat";
import { useUiStore } from "../../store/ui";
import { cn, formatTime, isToday, presenceStatus, previewText } from "../../lib/utils";
import { Avatar } from "../ui/Avatar";
import { UserPanel } from "./UserPanel";

function dmTime(iso: string): string {
  if (!iso) return "";
  if (isToday(iso)) return formatTime(iso);
  return new Intl.DateTimeFormat("es-ES", { day: "2-digit", month: "short" }).format(
    new Date(iso),
  );
}

export function DmSidebar() {
  const dms = useChatStore((state) => state.dms);
  const activeDmId = useChatStore((state) => state.activeDmId);
  const selectDm = useChatStore((state) => state.selectDm);
  const online = useChatStore((state) => state.online);
  const openModal = useUiStore((state) => state.openModal);

  const totalUnread = dms.reduce((total, dm) => total + dm.unread, 0);

  return (
    <aside className="sidebar dm-sidebar">
      <div className="sidebar-header">
        <div className="dm-header-title">
          <span>Mensajes directos</span>
          {totalUnread > 0 && <span className="dm-header-badge">{totalUnread}</span>}
        </div>
        <div className="dm-header-actions">
          <button
            className="icon-btn"
            onClick={() => openModal({ type: "new-dm" })}
            data-tooltip="Nueva conversación"
            aria-label="Nueva conversación"
          >
            <Plus size={17} />
          </button>
        </div>
      </div>

      <div className="sidebar-scroll">
        <button className="dm-search-fake" onClick={() => openModal({ type: "new-dm" })}>
          <Search size={15} />
          <span>Buscar o iniciar una conversación</span>
        </button>

        {dms.length > 0 ? (
          <div className="dm-list">
            <div className="channel-section-title dm-list-title">Tus conversaciones</div>
            {dms.map((dm) => {
              const active = activeDmId === dm.id;
              const status = presenceStatus(dm.otherUser, online);
              return (
                <button
                  key={dm.id}
                  className={cn("dm-item", active && "active", dm.unread > 0 && "unread")}
                  onClick={() => void selectDm(dm.id)}
                >
                  <Avatar
                    user={dm.otherUser}
                    size={36}
                    status={status}
                    showStatus
                  />
                  <span className="dm-item-copy">
                    <span className="dm-item-top">
                      <strong>{dm.otherUser.displayName}</strong>
                      {dm.lastMessage && (
                        <time>{dmTime(dm.lastMessage.createdAt)}</time>
                      )}
                    </span>
                    <span className="dm-item-preview">
                      {dm.lastMessage
                        ? `${dm.lastMessage.author.id === dm.otherUser.id ? "" : "Tú: "}${previewText(dm.lastMessage)}`
                        : dm.otherUser.customStatus || "Empezad a hablar"}
                    </span>
                  </span>
                  {dm.unread > 0 && (
                    <span className="dm-unread">{dm.unread > 99 ? "99+" : dm.unread}</span>
                  )}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="dm-empty">
            <div className="dm-empty-art">
              <Sparkles size={22} />
            </div>
            <strong>Aún no hay conversaciones</strong>
            <p>Busca a alguien por su nombre de usuario y abrid un canal privado.</p>
            <button className="btn btn-secondary btn-sm" onClick={() => openModal({ type: "new-dm" })}>
              <Plus size={15} />
              Nueva conversación
            </button>
          </div>
        )}

        <div className="sidebar-spacer" />

        <div className="dm-tip">
          <strong>Conversaciones privadas</strong>
          <p>Los mensajes directos solo los veis tú y la otra persona.</p>
        </div>
      </div>

      <UserPanel />
    </aside>
  );
}
