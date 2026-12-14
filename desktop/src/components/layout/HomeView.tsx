import { Compass, MessageCircle, Plus, Server, Users } from "lucide-react";
import { useChatStore } from "../../store/chat";
import { useUiStore } from "../../store/ui";
import { formatTime, isToday, presenceStatus, previewText } from "../../lib/utils";
import { Avatar } from "../ui/Avatar";
import { OrbitMark } from "../ui/Brand";

export function HomeView() {
  const user = useChatStore((state) => state.currentUser);
  const servers = useChatStore((state) => state.servers);
  const dms = useChatStore((state) => state.dms);
  const online = useChatStore((state) => state.online);
  const selectDm = useChatStore((state) => state.selectDm);
  const selectServer = useChatStore((state) => state.selectServer);
  const openModal = useUiStore((state) => state.openModal);

  const onlineCount = new Set(Object.keys(online)).size;
  const recent = dms.slice(0, 5);

  return (
    <div className="home-view">
      <div className="home-hero">
        <div className="home-hero-glow" />
        <div className="home-hero-copy">
          <span className="eyebrow">
            <span className="eyebrow-dot" />
            Centro de tu órbita
          </span>
          <h1>
            Hola, <span>{user?.displayName?.split(" ")[0] ?? "astronauta"}</span>.
          </h1>
          <p>
            Tus conversaciones, tu gente y tus espacios, en un solo lugar. Elige
            dónde quieres aterrizar hoy.
          </p>
          <div className="home-quick-actions">
            <button className="btn btn-primary" onClick={() => openModal({ type: "new-dm" })}>
              <MessageCircle size={17} />
              Nueva conversación
            </button>
            <button className="btn btn-secondary" onClick={() => openModal({ type: "create-server" })}>
              <Plus size={17} />
              Crear servidor
            </button>
            <button className="btn btn-ghost" onClick={() => openModal({ type: "join-server" })}>
              <Compass size={17} />
              Unirme con código
            </button>
          </div>
        </div>
        <div className="home-hero-mark" aria-hidden="true">
          <OrbitMark size={148} withBackground={false} />
        </div>
      </div>

      <div className="home-stats">
        <div className="home-stat">
          <span className="home-stat-icon violet">
            <Server size={18} />
          </span>
          <div>
            <strong>{servers.length}</strong>
            <span>servidores</span>
          </div>
        </div>
        <div className="home-stat">
          <span className="home-stat-icon cyan">
            <MessageCircle size={18} />
          </span>
          <div>
            <strong>{dms.length}</strong>
            <span>conversaciones</span>
          </div>
        </div>
        <div className="home-stat">
          <span className="home-stat-icon green">
            <Users size={18} />
          </span>
          <div>
            <strong>{onlineCount}</strong>
            <span>en línea ahora</span>
          </div>
        </div>
      </div>

      <div className="home-columns">
        <section className="home-panel">
          <header>
            <div>
              <h2>Conversaciones recientes</h2>
              <p>Retoma donde lo dejaste.</p>
            </div>
            <button className="icon-btn" onClick={() => openModal({ type: "new-dm" })} aria-label="Nueva conversación">
              <Plus size={17} />
            </button>
          </header>
          {recent.length > 0 ? (
            <div className="home-dm-list">
              {recent.map((dm) => (
                <button key={dm.id} className="home-dm-row" onClick={() => void selectDm(dm.id)}>
                  <Avatar
                    user={dm.otherUser}
                    size={40}
                    status={presenceStatus(dm.otherUser, online)}
                    showStatus
                  />
                  <span className="home-dm-copy">
                    <strong>{dm.otherUser.displayName}</strong>
                    <span>{previewText(dm.lastMessage) || "Empezad a hablar"}</span>
                  </span>
                  {dm.lastMessage && (
                    <time>
                      {isToday(dm.lastMessage.createdAt)
                        ? formatTime(dm.lastMessage.createdAt)
                        : new Intl.DateTimeFormat("es-ES", {
                            day: "2-digit",
                            month: "short",
                          }).format(new Date(dm.lastMessage.createdAt))}
                    </time>
                  )}
                  {dm.unread > 0 && <span className="dm-unread">{dm.unread}</span>}
                </button>
              ))}
            </div>
          ) : (
            <div className="home-empty">
              <p>Todavía no tienes conversaciones. Busca a alguien por su usuario.</p>
              <button className="btn btn-secondary btn-sm" onClick={() => openModal({ type: "new-dm" })}>
                Buscar personas
              </button>
            </div>
          )}
        </section>

        <section className="home-panel">
          <header>
            <div>
              <h2>Tus espacios</h2>
              <p>Comunidades a las que perteneces.</p>
            </div>
          </header>
          <div className="home-server-list">
            {servers.slice(0, 6).map((server) => (
              <button
                key={server.id}
                className="home-server-row"
                onClick={() => void selectServer(server.id)}
              >
                <span
                  className="home-server-avatar"
                  style={{
                    background:
                      server.iconUrl
                        ? undefined
                        : "linear-gradient(135deg, rgba(124,92,255,.35), rgba(34,211,238,.2))",
                  }}
                >
                  {server.iconUrl ? (
                    <img src={server.iconUrl} alt="" />
                  ) : (
                    server.name.slice(0, 1).toUpperCase()
                  )}
                </span>
                <span className="home-server-copy">
                  <strong>{server.name}</strong>
                  <span>
                    {server.memberCount} {server.memberCount === 1 ? "miembro" : "miembros"}
                    {server.role === "owner" ? " · Tu espacio" : ""}
                  </span>
                </span>
                {server.unread > 0 && <span className="dm-unread">{server.unread}</span>}
              </button>
            ))}
          </div>
          {servers.length === 0 && (
            <div className="home-empty">
              <p>Crea tu primer servidor y empieza a reunir a tu gente.</p>
              <button className="btn btn-secondary btn-sm" onClick={() => openModal({ type: "create-server" })}>
                Crear servidor
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
