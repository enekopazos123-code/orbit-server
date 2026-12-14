import { useEffect, useRef, useState } from "react";
import { MessageCircle, Search, UserPlus, Users } from "lucide-react";
import { useChatStore } from "../../store/chat";
import { getErrorMessage, presenceStatus } from "../../lib/utils";
import type { User } from "../../types";
import { Avatar } from "../ui/Avatar";
import { Modal } from "../ui/Modal";
import { Spinner } from "../ui/Spinner";

export function NewDmModal({ onClose }: { onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<User[]>([]);
  const [searching, setSearching] = useState(false);
  const [creatingId, setCreatingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const searchUsers = useChatStore((state) => state.searchUsers);
  const createDm = useChatStore((state) => state.createDm);
  const online = useChatStore((state) => state.online);
  const dms = useChatStore((state) => state.dms);
  const currentUser = useChatStore((state) => state.currentUser);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    const clean = query.trim();
    if (clean.length < 2) {
      setResults([]);
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const users = await searchUsers(clean);
        if (!cancelled) {
          setResults(users.filter((user) => user.id !== currentUser?.id));
          setError(null);
        }
      } catch (caught) {
        if (!cancelled) setError(getErrorMessage(caught));
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 320);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, searchUsers, currentUser?.id]);

  const startConversation = async (user: User) => {
    setCreatingId(user.id);
    setError(null);
    try {
      await createDm(user.id);
      onClose();
    } catch (caught) {
      setError(getErrorMessage(caught));
      setCreatingId(null);
    }
  };

  const recent = dms.slice(0, 4);

  return (
    <Modal
      title="Nueva conversación"
      subtitle="Busca a alguien por su nombre o nombre de usuario."
      onClose={onClose}
      size="sm"
    >
      <div className="modal-form">
        <label className="input-with-icon dm-search-input">
          <Search size={17} />
          <input
            ref={inputRef}
            className="input"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscar personas…"
            spellCheck={false}
          />
          {searching && <Spinner size={15} />}
        </label>

        {error && <div className="form-error">{error}</div>}

        {query.trim().length >= 2 ? (
          <div className="dm-search-results">
            {results.length > 0 ? (
              results.map((user) => {
                const status = presenceStatus(user, online);
                const existing = dms.find((dm) => dm.otherUser.id === user.id);
                return (
                  <button
                    key={user.id}
                    className="dm-result"
                    onClick={() => void startConversation(user)}
                    disabled={creatingId !== null}
                  >
                    <Avatar user={user} size={38} status={status} showStatus />
                    <span className="dm-result-copy">
                      <strong>{user.displayName}</strong>
                      <span>
                        @{user.username}
                        {user.customStatus ? ` · ${user.customStatus}` : ""}
                      </span>
                    </span>
                    {creatingId === user.id ? (
                      <Spinner size={16} />
                    ) : existing ? (
                      <span className="dm-result-tag">
                        <MessageCircle size={13} />
                        Abrir
                      </span>
                    ) : (
                      <span className="dm-result-tag">
                        <UserPlus size={13} />
                        Escribir
                      </span>
                    )}
                  </button>
                );
              })
            ) : (
              !searching && (
                <div className="dm-search-empty">
                  <Users size={22} />
                  <p>No se encontró a nadie con «{query.trim()}».</p>
                  <span>Prueba con su nombre de usuario exacto.</span>
                </div>
              )
            )}
          </div>
        ) : (
          <div className="dm-recent">
            <div className="channel-section-title">Conversaciones recientes</div>
            {recent.length > 0 ? (
              recent.map((dm) => (
                <button
                  key={dm.id}
                  className="dm-result"
                  onClick={() => {
                    void useChatStore.getState().selectDm(dm.id);
                    onClose();
                  }}
                >
                  <Avatar
                    user={dm.otherUser}
                    size={38}
                    status={presenceStatus(dm.otherUser, online)}
                    showStatus
                  />
                  <span className="dm-result-copy">
                    <strong>{dm.otherUser.displayName}</strong>
                    <span>@{dm.otherUser.username}</span>
                  </span>
                  <span className="dm-result-tag">
                    <MessageCircle size={13} />
                    Abrir
                  </span>
                </button>
              ))
            ) : (
              <div className="dm-search-empty">
                <MessageCircle size={22} />
                <p>Escribe al menos 2 letras para buscar personas.</p>
                <span>Necesitas compartir un servidor o conocer su usuario.</span>
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
