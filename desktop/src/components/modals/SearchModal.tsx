import { useEffect, useRef, useState } from "react";
import { Hash, MessageCircle, Search } from "lucide-react";
import { api } from "../../lib/api";
import { useChatStore } from "../../store/chat";
import { useUiStore } from "../../store/ui";
import { cn, formatDateTime, getErrorMessage } from "../../lib/utils";
import type { Message } from "../../types";
import { Avatar } from "../ui/Avatar";
import { Modal } from "../ui/Modal";
import { Spinner } from "../ui/Spinner";

export function SearchModal({ onClose }: { onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Message[]>([]);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const activeChannelId = useChatStore((state) => state.activeChannelId);
  const activeDmId = useChatStore((state) => state.activeDmId);
  const servers = useChatStore((state) => state.servers);
  const dms = useChatStore((state) => state.dms);
  const messages = useChatStore((state) => state.messages);
  const openChannel = useChatStore((state) => state.openChannel);
  const selectDm = useChatStore((state) => state.selectDm);
  const toast = useUiStore((state) => state.toast);

  const dm = activeDmId ? dms.find((item) => item.id === activeDmId) : null;
  const server = activeChannelId
    ? servers.find((item) => item.channels.some((channel) => channel.id === activeChannelId))
    : null;
  const channel = activeChannelId
    ? server?.channels.find((item) => item.id === activeChannelId)
    : null;

  const type = dm ? "dm" : channel ? "channel" : null;
  const conversationId = dm?.id ?? channel?.id ?? null;
  const title = dm
    ? `Buscar en la conversación con ${dm.otherUser.displayName}`
    : channel
      ? `Buscar en #${channel.name}`
      : "Buscar";

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!type || !conversationId) return;
    const clean = query.trim();
    if (clean.length < 2) {
      setResults([]);
      setError(null);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const data = await api<{ messages: Message[] }>(
          `/api/conversations/${type}/${conversationId}/search?q=${encodeURIComponent(clean)}`,
        );
        if (!cancelled) {
          setResults(data.messages);
          setError(null);
        }
      } catch (caught) {
        if (!cancelled) setError(getErrorMessage(caught));
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, type, conversationId]);

  const jumpTo = (message: Message) => {
    onClose();
    const attempt = (tries: number) => {
      const target = document.getElementById(`message-${message.id}`);
      if (target) {
        window.setTimeout(() => {
          target.scrollIntoView({ behavior: "smooth", block: "center" });
          target.classList.add("message-highlight");
          window.setTimeout(() => target.classList.remove("message-highlight"), 1800);
        }, 120);
        return;
      }
      if (tries > 0) {
        window.setTimeout(() => attempt(tries - 1), 160);
        return;
      }
      toast({
        kind: "info",
        title: "Mensaje fuera del historial cargado",
        description: "Desplázate hacia arriba en la conversación para cargar mensajes anteriores.",
      });
    };
    attempt(6);
  };

  return (
    <Modal
      title={title}
      subtitle="Busca palabras concretas dentro de este historial."
      onClose={onClose}
      size="md"
      className="search-modal"
    >
      <div className="modal-form">
        <label className="input-with-icon dm-search-input">
          <Search size={17} />
          <input
            ref={inputRef}
            className="input"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Escribe una palabra o frase…"
            spellCheck={false}
          />
          {searching && <Spinner size={15} />}
        </label>

        {!type && (
          <div className="dm-search-empty">
            <MessageCircle size={22} />
            <p>Abre un canal o una conversación para buscar en su historial.</p>
          </div>
        )}

        {error && <div className="form-error">{error}</div>}

        {type && query.trim().length >= 2 && !searching && (
          <div className="search-summary">
            {results.length > 0
              ? `${results.length} ${results.length === 1 ? "resultado" : "resultados"}`
              : "Sin resultados"}
          </div>
        )}

        <div className="search-results">
          {results.map((message) => {
            const loaded = Boolean(
              messages[`${message.conversationType}:${message.conversationId}`]?.some(
                (item) => item.id === message.id,
              ),
            );
            return (
              <button
                key={message.id}
                className={cn("search-result", !loaded && "search-result-old")}
                onClick={() => {
                  if (dm && message.conversationId !== dm.id) {
                    void selectDm(message.conversationId);
                  } else if (server && message.conversationId !== channel?.id) {
                    void openChannel(server.id, message.conversationId);
                  }
                  jumpTo(message);
                }}
              >
                <Avatar user={message.author} size={32} />
                <span className="search-result-copy">
                  <span className="search-result-head">
                    <strong>{message.author.displayName}</strong>
                    <time>{formatDateTime(message.createdAt)}</time>
                  </span>
                  <span className="search-result-text">
                    {message.content || "Mensaje con archivo adjunto"}
                  </span>
                </span>
                <span className="search-result-icon">
                  {message.conversationType === "channel" ? (
                    <Hash size={14} />
                  ) : (
                    <MessageCircle size={14} />
                  )}
                </span>
              </button>
            );
          })}
        </div>

        {results.length === 0 && query.trim().length >= 2 && !searching && !error && (
          <div className="dm-search-empty">
            <Search size={22} />
            <p>No hay mensajes que coincidan con «{query.trim()}».</p>
            <span>Prueba con menos palabras o con otra expresión.</span>
          </div>
        )}

        {query.trim().length < 2 && (
          <p className="search-hint">
            Escribe al menos 2 caracteres. La búsqueda no distingue mayúsculas de minúsculas.
          </p>
        )}
      </div>
    </Modal>
  );
}
