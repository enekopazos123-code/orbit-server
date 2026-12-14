import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowDown, Hash, Loader2, MessageCircle } from "lucide-react";
import { useChatStore } from "../../store/chat";
import type { ConversationType, Message, ServerMember, TypingUser, User } from "../../types";
import { formatDateLabel } from "../../lib/utils";
import { Spinner } from "../ui/Spinner";
import { MessageItem } from "./MessageItem";

const GROUP_WINDOW_MS = 7 * 60 * 1000;
const EMPTY_MESSAGES: Message[] = [];
const EMPTY_TYPING: TypingUser[] = [];

function isGroupStart(message: Message, previous: Message | null): boolean {
  if (!previous) return true;
  if (message.author.id !== previous.author.id) return true;
  if (message.replyTo) return true;
  if (previous.replyTo) return false;
  const current = new Date(message.createdAt).getTime();
  const before = new Date(previous.createdAt).getTime();
  if (!Number.isFinite(current) || !Number.isFinite(before)) return true;
  return current - before > GROUP_WINDOW_MS;
}

function sameDay(a: string, b: string): boolean {
  const first = new Date(a);
  const second = new Date(b);
  return (
    first.getFullYear() === second.getFullYear() &&
    first.getMonth() === second.getMonth() &&
    first.getDate() === second.getDate()
  );
}

export function MessageList({
  type,
  id,
  onReply,
  onProfile,
  onOpenImage,
  emptyTitle,
  emptyDescription,
  members,
}: {
  type: ConversationType;
  id: string;
  onReply: (message: Message) => void;
  onProfile: (user: User) => void;
  onOpenImage: (src: string, name: string) => void;
  emptyTitle: string;
  emptyDescription: string;
  members?: ServerMember[];
}) {
  const key = `${type}:${id}`;
  const messages = useChatStore((state) => state.messages[key] ?? EMPTY_MESSAGES);
  const loading = useChatStore((state) => Boolean(state.loadingMessages[key]));
  const hasMore = useChatStore((state) => state.hasMore[key] !== false);
  const typing = useChatStore((state) => state.typing[key] ?? EMPTY_TYPING);
  const currentUser = useChatStore((state) => state.currentUser);
  const fetchOlder = useChatStore((state) => state.fetchOlderMessages);
  const loadMessages = useChatStore((state) => state.loadMessages);

  const scrollRef = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const previousKey = useRef(key);
  const [showJump, setShowJump] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);

  useLayoutEffect(() => {
    if (previousKey.current !== key) {
      previousKey.current = key;
      stickToBottom.current = true;
      setShowJump(false);
      const node = scrollRef.current;
      if (node) node.scrollTop = node.scrollHeight;
    }
  }, [key]);

  useEffect(() => {
    const node = scrollRef.current;
    if (!node) return;
    if (stickToBottom.current) {
      node.scrollTop = node.scrollHeight;
    }
  }, [messages.length, key]);

  useEffect(() => {
    void loadMessages(type, id);
  }, [type, id, loadMessages]);

  useEffect(() => {
    const node = scrollRef.current;
    if (!node) return;
    const onScroll = () => {
      const distance = node.scrollHeight - node.scrollTop - node.clientHeight;
      stickToBottom.current = distance < 120;
      setShowJump(distance > 360);
    };
    node.addEventListener("scroll", onScroll, { passive: true });
    return () => node.removeEventListener("scroll", onScroll);
  }, []);

  const scrollToBottom = useCallback((smooth = true) => {
    const node = scrollRef.current;
    if (!node) return;
    stickToBottom.current = true;
    setShowJump(false);
    node.scrollTo({ top: node.scrollHeight, behavior: smooth ? "smooth" : "auto" });
  }, []);

  useEffect(() => {
    if (stickToBottom.current && messages.length > 0) {
      const node = scrollRef.current;
      if (node) node.scrollTop = node.scrollHeight;
    }
  }, [messages[messages.length - 1]?.id, typing.length]);

  const loadOlder = async () => {
    if (loadingOlder || !hasMore) return;
    const node = scrollRef.current;
    if (!node) return;
    const previousHeight = node.scrollHeight;
    const previousTop = node.scrollTop;
    setLoadingOlder(true);
    try {
      await fetchOlder(type, id);
      requestAnimationFrame(() => {
        if (!scrollRef.current) return;
        scrollRef.current.scrollTop =
          scrollRef.current.scrollHeight - previousHeight + previousTop;
      });
    } finally {
      setLoadingOlder(false);
    }
  };

  const roleFor = (userId: string): "owner" | "admin" | "member" | undefined =>
    members?.find((member) => member.user.id === userId)?.role;

  const canDeleteAny = (() => {
    if (!members || !currentUser) return false;
    const me = members.find((member) => member.user.id === currentUser.id);
    return me?.role === "owner" || me?.role === "admin";
  })();

  if (loading && messages.length === 0) {
    return (
      <div className="messages-loading">
        <Spinner size={22} />
        <span>Cargando mensajes…</span>
      </div>
    );
  }

  return (
    <div className="message-scroll" ref={scrollRef}>
      <div className="message-list">
        {hasMore && (
          <div className="message-history">
            <button className="btn btn-ghost btn-sm" onClick={() => void loadOlder()} disabled={loadingOlder}>
              {loadingOlder ? <Loader2 size={14} className="spin" /> : null}
              {loadingOlder ? "Cargando…" : "Cargar mensajes anteriores"}
            </button>
          </div>
        )}

        {messages.length === 0 ? (
          <div className="message-empty">
            <span className="message-empty-icon">
              {type === "channel" ? <Hash size={26} /> : <MessageCircle size={26} />}
            </span>
            <h3>{emptyTitle}</h3>
            <p>{emptyDescription}</p>
          </div>
        ) : (
          <div className="message-stack">
            {messages.map((message, index) => {
              const previous = index > 0 ? messages[index - 1] : null;
              const showDate = !previous || !sameDay(previous.createdAt, message.createdAt);
              return (
                <div key={message.id}>
                  {showDate && (
                    <div className="date-divider">
                      <span>{formatDateLabel(message.createdAt)}</span>
                    </div>
                  )}
                  <MessageItem
                    message={message}
                    groupStart={showDate || isGroupStart(message, previous)}
                    currentUserId={currentUser?.id ?? null}
                    authorRole={roleFor(message.author.id)}
                    canDeleteAny={canDeleteAny}
                    onReply={onReply}
                    onProfile={onProfile}
                    onOpenImage={onOpenImage}
                    onJumpToMessage={(messageId) => {
                      const target = document.getElementById(`message-${messageId}`);
                      if (target) {
                        target.scrollIntoView({ behavior: "smooth", block: "center" });
                        target.classList.add("message-highlight");
                        window.setTimeout(
                          () => target.classList.remove("message-highlight"),
                          1600,
                        );
                      }
                    }}
                  />
                </div>
              );
            })}
          </div>
        )}

        {typing.length > 0 && (
          <div className="typing-indicator">
            <span className="typing-dots">
              <span />
              <span />
              <span />
            </span>
            <span>
              {typing.length === 1
                ? `${typing[0].displayName} está escribiendo…`
                : typing.length === 2
                  ? `${typing[0].displayName} y ${typing[1].displayName} están escribiendo…`
                  : "Varios miembros están escribiendo…"}
            </span>
          </div>
        )}
      </div>

      {showJump && (
        <button className="jump-to-bottom" onClick={() => scrollToBottom()} aria-label="Ir al final">
          <ArrowDown size={17} />
          <span>Nuevos mensajes</span>
        </button>
      )}
    </div>
  );
}
