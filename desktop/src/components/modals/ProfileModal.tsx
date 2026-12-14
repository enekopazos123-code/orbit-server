import { useEffect, useState } from "react";
import {
  CalendarDays,
  Copy,
  Crown,
  MessageCircle,
  Pencil,
  Phone,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { api } from "../../lib/api";
import { useChatStore } from "../../store/chat";
import { useUiStore } from "../../store/ui";
import { useVoiceStore } from "../../store/voice";
import {
  fallbackCopy,
  formatDateTime,
  getErrorMessage,
  presenceStatus,
  statusLabel,
} from "../../lib/utils";
import type { User } from "../../types";
import { Avatar } from "../ui/Avatar";
import { Modal } from "../ui/Modal";
import { Spinner } from "../ui/Spinner";

export function ProfileModal({
  userId,
  onClose,
}: {
  userId: string;
  onClose: () => void;
}) {
  const currentUser = useChatStore((state) => state.currentUser);
  const online = useChatStore((state) => state.online);
  const members = useChatStore((state) => state.members);
  const createDm = useChatStore((state) => state.createDm);
  const joinCall = useVoiceStore((state) => state.joinCall);
  const voicePhase = useVoiceStore((state) => state.phase);
  const openModal = useUiStore((state) => state.openModal);
  const toast = useUiStore((state) => state.toast);

  const memberUser = Object.values(members)
    .flat()
    .find((member) => member.user.id === userId)?.user;
  const memberRole = Object.values(members)
    .flat()
    .find((member) => member.user.id === userId)?.role;

  const [user, setUser] = useState<User | null>(
    currentUser?.id === userId ? currentUser : (memberUser ?? null),
  );
  const [loading, setLoading] = useState(!user);
  const [working, setWorking] = useState<"dm" | "call" | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (currentUser?.id === userId) {
      setUser(currentUser);
      setLoading(false);
      return;
    }
    setLoading(true);
    void api<{ user: User }>(`/api/users/${userId}`)
      .then((data) => {
        if (!cancelled) setUser(data.user);
      })
      .catch((error) => {
        if (!cancelled) {
          toast({
            kind: "error",
            title: "No se pudo cargar el perfil",
            description: getErrorMessage(error),
          });
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [userId, currentUser, toast]);

  const isSelf = currentUser?.id === userId;
  const status = user ? (isSelf ? presenceStatus(user, { [userId]: true }) : presenceStatus(user, online)) : "offline";

  const openDm = async () => {
    if (!user || isSelf) return;
    setWorking("dm");
    try {
      await createDm(user.id);
      onClose();
    } catch (error) {
      toast({
        kind: "error",
        title: "No se pudo abrir la conversación",
        description: getErrorMessage(error),
      });
    } finally {
      setWorking(null);
    }
  };

  const callUser = async () => {
    if (!user || isSelf) return;
    setWorking("call");
    try {
      const dm = await createDm(user.id);
      onClose();
      if (voicePhase === "idle") {
        await joinCall(
          {
            type: "dm",
            id: dm.id,
            name: user.displayName,
            subtitle: `@${user.username}`,
            avatarUrl: user.avatarUrl,
            voiceChannel: false,
          },
          "voice",
        );
      }
    } catch (error) {
      toast({
        kind: "error",
        title: "No se pudo iniciar la llamada",
        description: getErrorMessage(error),
      });
    } finally {
      setWorking(null);
    }
  };

  const copyUsername = async () => {
    if (!user) return;
    try {
      await fallbackCopy(`@${user.username}`);
      toast({ kind: "success", title: "Nombre de usuario copiado", description: `@${user.username}` });
    } catch {
      // Ignorado.
    }
  };

  return (
    <Modal onClose={onClose} size="sm" hideHeader bodyClassName="profile-modal-body">
      {loading && !user ? (
        <div className="profile-loading">
          <Spinner size={22} />
          <span>Cargando perfil…</span>
        </div>
      ) : user ? (
        <>
          <div className="profile-banner">
            <div className="profile-banner-glow" />
            <button className="icon-btn profile-close" onClick={onClose} aria-label="Cerrar">
              ✕
            </button>
            <div className="profile-avatar-wrap">
              <Avatar user={user} size={86} status={status} showStatus />
            </div>
          </div>

          <div className="profile-content">
            <div className="profile-name-row">
              <div>
                <h2>
                  {user.displayName}
                  {memberRole === "owner" && <Crown size={16} className="member-role-owner" />}
                  {memberRole === "admin" && <ShieldCheck size={16} className="member-role-admin" />}
                </h2>
                <button className="profile-username" onClick={() => void copyUsername()}>
                  @{user.username}
                  <Copy size={12} />
                </button>
              </div>
              {user.isBot && <span className="bot-badge">BOT</span>}
            </div>

            <div className="profile-status-card">
              <span className={`status-dot status-${status}`} />
              <div>
                <strong>{statusLabel(status)}</strong>
                <span>{user.customStatus || "Sin estado personalizado"}</span>
              </div>
            </div>

            {user.bio ? (
              <div className="profile-bio">
                <span className="eyebrow-mini">
                  <Sparkles size={12} />
                  Sobre mí
                </span>
                <p>{user.bio}</p>
              </div>
            ) : (
              <p className="profile-bio-empty">Esta persona todavía no ha escrito una biografía.</p>
            )}

            <div className="profile-meta">
              <span>
                <CalendarDays size={14} />
                Se unió el {formatDateTime(user.createdAt).split(",")[0]}
              </span>
              {user.lastSeenAt && status === "offline" && (
                <span>Última vez: {formatDateTime(user.lastSeenAt)}</span>
              )}
            </div>

            <div className="profile-actions">
              {isSelf ? (
                <button
                  className="btn btn-secondary"
                  onClick={() => openModal({ type: "settings", tab: "profile" })}
                >
                  <Pencil size={16} />
                  Editar mi perfil
                </button>
              ) : (
                <>
                  <button
                    className="btn btn-primary"
                    onClick={() => void openDm()}
                    disabled={working !== null}
                  >
                    {working === "dm" ? <Spinner size={16} /> : <MessageCircle size={16} />}
                    Mensaje
                  </button>
                  <button
                    className="btn btn-secondary"
                    onClick={() => void callUser()}
                    disabled={working !== null}
                  >
                    {working === "call" ? <Spinner size={16} /> : <Phone size={16} />}
                    Llamar
                  </button>
                </>
              )}
            </div>
          </div>
        </>
      ) : (
        <div className="profile-loading">
          <p>No se pudo cargar este perfil.</p>
          <button className="btn btn-ghost btn-sm" onClick={onClose}>
            Cerrar
          </button>
        </div>
      )}
    </Modal>
  );
}
