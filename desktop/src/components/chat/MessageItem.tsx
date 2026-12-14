import { useEffect, useRef, useState } from "react";
import {
  Check,
  Copy,
  Crown,
  Download,
  File,
  FileArchive,
  FileText,
  MoreHorizontal,
  Pencil,
  Reply,
  ShieldCheck,
  SmilePlus,
  Trash2,
  X,
} from "lucide-react";
import { mediaUrl } from "../../lib/api";
import { playMessageSound } from "../../lib/sound";
import { useChatStore } from "../../store/chat";
import { useUiStore } from "../../store/ui";
import {
  cn,
  fallbackCopy,
  formatBytes,
  formatDateTime,
  formatTime,
  getErrorMessage,
} from "../../lib/utils";
import type { Message, User } from "../../types";
import { Avatar } from "../ui/Avatar";
import { Markdown } from "./Markdown";
import { Spinner } from "../ui/Spinner";

const QUICK_REACTIONS = ["👍", "❤️", "🔥", "😂", "🎉", "👀"];

function FileIcon({ mime }: { mime: string }) {
  if (mime === "application/pdf" || mime.startsWith("text/")) return <FileText size={20} />;
  if (mime.includes("zip") || mime.includes("word") || mime.includes("sheet"))
    return <FileArchive size={20} />;
  return <File size={20} />;
}

export function MessageItem({
  message,
  groupStart,
  currentUserId,
  authorRole,
  canDeleteAny,
  onReply,
  onProfile,
  onOpenImage,
  onJumpToMessage,
}: {
  message: Message;
  groupStart: boolean;
  currentUserId: string | null;
  authorRole?: "owner" | "admin" | "member";
  canDeleteAny?: boolean;
  onReply: (message: Message) => void;
  onProfile: (user: User) => void;
  onOpenImage: (src: string, name: string) => void;
  onJumpToMessage: (messageId: string) => void;
}) {
  const [reactionPickerOpen, setReactionPickerOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.content);
  const [saving, setSaving] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const editRef = useRef<HTMLTextAreaElement>(null);
  const toast = useUiStore((state) => state.toast);
  const toggleReaction = useChatStore((state) => state.toggleReaction);
  const editMessage = useChatStore((state) => state.editMessage);
  const deleteMessage = useChatStore((state) => state.deleteMessage);

  const own = message.author.id === currentUserId;
  const canDelete = own || canDeleteAny;

  useEffect(() => {
    if (!reactionPickerOpen && !menuOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!wrapperRef.current?.contains(event.target as Node)) {
        setReactionPickerOpen(false);
        setMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [reactionPickerOpen, menuOpen]);

  useEffect(() => {
    if (editing) {
      setDraft(message.content);
      requestAnimationFrame(() => {
        editRef.current?.focus();
        editRef.current?.setSelectionRange(message.content.length, message.content.length);
      });
    }
  }, [editing, message.content]);

  useEffect(() => {
    setDraft(message.content);
  }, [message.content]);

  const react = (emoji: string) => {
    toggleReaction(message.id, emoji);
    setReactionPickerOpen(false);
  };

  const saveEdit = async () => {
    const clean = draft.trim();
    if (!clean) return;
    if (clean === message.content.trim()) {
      setEditing(false);
      return;
    }
    setSaving(true);
    try {
      await editMessage(message.id, clean);
      setEditing(false);
    } catch (error) {
      toast({
        kind: "error",
        title: "No se pudo editar",
        description: getErrorMessage(error),
      });
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    setMenuOpen(false);
    if (!window.confirm("¿Eliminar este mensaje? Esta acción no se puede deshacer.")) return;
    try {
      await deleteMessage(message.id);
    } catch (error) {
      toast({
        kind: "error",
        title: "No se pudo eliminar",
        description: getErrorMessage(error),
      });
    }
  };

  const copyText = async () => {
    try {
      await fallbackCopy(message.content);
      setMenuOpen(false);
      toast({ kind: "success", title: "Mensaje copiado" });
    } catch {
      toast({ kind: "error", title: "No se pudo copiar el mensaje" });
    }
  };

  const attachment = message.attachment;
  const image = attachment?.kind === "image" ? mediaUrl(attachment.url) : null;

  return (
    <div
      id={`message-${message.id}`}
      ref={wrapperRef}
      className={cn(
        "message-row",
        groupStart && "message-group-start",
        !groupStart && "message-grouped",
      )}
      onDoubleClick={() => {
        if (!editing) onReply(message);
      }}
    >
      <div className="message-gutter">
        {groupStart ? (
          <button
            className="message-avatar-btn"
            onClick={() => onProfile(message.author)}
            aria-label={`Perfil de ${message.author.displayName}`}
          >
            <Avatar user={message.author} size={40} />
          </button>
        ) : (
          <span className="message-hover-time" title={formatDateTime(message.createdAt)}>
            {formatTime(message.createdAt)}
          </span>
        )}
      </div>

      <div className="message-body">
        {groupStart && (
          <div className="message-header">
            <button
              className={cn(
                "message-author",
                authorRole === "owner" && "role-owner",
                authorRole === "admin" && "role-admin",
              )}
              onClick={() => onProfile(message.author)}
            >
              {authorRole === "owner" && <Crown size={12} className="role-icon" />}
              {authorRole === "admin" && <ShieldCheck size={12} className="role-icon" />}
              {message.author.displayName}
            </button>
            {message.author.isBot && <span className="bot-badge">BOT</span>}
            <time title={formatDateTime(message.createdAt)}>
              {formatTime(message.createdAt)}
            </time>
          </div>
        )}

        {message.replyTo && (
          <button
            className="message-reply-preview"
            onClick={() => onJumpToMessage(message.replyTo!.id)}
          >
            <Reply size={13} />
            <strong>{message.replyTo.author.displayName}</strong>
            <span>{message.replyTo.content || "Mensaje con archivo"}</span>
          </button>
        )}

        {editing ? (
          <div className="message-editor">
            <textarea
              ref={editRef}
              className="input message-edit-textarea"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  setEditing(false);
                  setDraft(message.content);
                }
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  void saveEdit();
                }
              }}
              rows={Math.min(8, draft.split("\n").length + 1)}
              maxLength={4000}
            />
            <div className="message-editor-actions">
              <span>
                Enter para guardar · Esc para cancelar
              </span>
              <button
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  setEditing(false);
                  setDraft(message.content);
                }}
              >
                Cancelar
              </button>
              <button
                className="btn btn-primary btn-sm"
                onClick={() => void saveEdit()}
                disabled={saving || !draft.trim()}
              >
                {saving ? <Spinner size={14} /> : <Check size={14} />}
                Guardar
              </button>
            </div>
          </div>
        ) : (
          message.content && <Markdown content={message.content} />
        )}

        {attachment && (
          <div className={cn("message-attachment", image && "attachment-image-wrap")}>
            {image ? (
              <button
                className="attachment-image-button"
                onClick={() => onOpenImage(image, attachment.name)}
              >
                <img
                  src={image}
                  alt={attachment.name}
                  className="attachment-image"
                  loading="lazy"
                />
                <span className="attachment-image-overlay">
                  <span>{attachment.name}</span>
                  <span>{formatBytes(attachment.size)}</span>
                </span>
              </button>
            ) : (
              <div className="attachment-file">
                <span className="attachment-file-icon">
                  <FileIcon mime={attachment.mime} />
                </span>
                <span className="attachment-file-copy">
                  <strong>{attachment.name}</strong>
                  <span>{formatBytes(attachment.size)}</span>
                </span>
                <button
                  className="icon-btn"
                  onClick={() => {
                    void import("../../lib/utils").then(({ openExternal }) =>
                      openExternal(mediaUrl(attachment.url)),
                    );
                  }}
                  data-tooltip="Abrir archivo"
                  aria-label="Abrir archivo"
                >
                  <Download size={17} />
                </button>
              </div>
            )}
          </div>
        )}

        {message.editedAt && <span className="message-edited">(editado)</span>}

        {message.reactions.length > 0 && (
          <div className="message-reactions">
            {message.reactions.map((reaction) => {
              const mine = Boolean(currentUserId && reaction.users.includes(currentUserId));
              return (
                <button
                  key={reaction.emoji}
                  className={cn("reaction-chip", mine && "mine")}
                  onClick={() => {
                    toggleReaction(message.id, reaction.emoji);
                    playMessageSound();
                  }}
                  title={mine ? "Quitar reacción" : "Reaccionar"}
                >
                  <span>{reaction.emoji}</span>
                  <span>{reaction.users.length}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="message-toolbar">
        {reactionPickerOpen && (
          <div className="reaction-picker">
            {QUICK_REACTIONS.map((emoji) => (
              <button key={emoji} onClick={() => react(emoji)} aria-label={`Reaccionar ${emoji}`}>
                {emoji}
              </button>
            ))}
          </div>
        )}
        {menuOpen && (
          <div className="message-menu">
            <button onClick={() => setReactionPickerOpen(true)}>
              <SmilePlus size={15} />
              Reaccionar
            </button>
            <button onClick={() => onReply(message)}>
              <Reply size={15} />
              Responder
            </button>
            {message.content && (
              <button onClick={() => void copyText()}>
                <Copy size={15} />
                Copiar texto
              </button>
            )}
            {own && !editing && (
              <button
                onClick={() => {
                  setMenuOpen(false);
                  setEditing(true);
                }}
              >
                <Pencil size={15} />
                Editar
              </button>
            )}
            {canDelete && (
              <button className="danger" onClick={() => void remove()}>
                <Trash2 size={15} />
                Eliminar
              </button>
            )}
          </div>
        )}
        <div className="message-toolbar-buttons">
          <button
            className="icon-btn"
            onClick={() => {
              setMenuOpen(false);
              setReactionPickerOpen((open) => !open);
            }}
            aria-label="Añadir reacción"
          >
            <SmilePlus size={16} />
          </button>
          <button
            className="icon-btn"
            onClick={() => onReply(message)}
            aria-label="Responder"
          >
            <Reply size={16} />
          </button>
          <button
            className="icon-btn"
            onClick={() => {
              setReactionPickerOpen(false);
              setMenuOpen((open) => !open);
            }}
            aria-label="Más opciones"
          >
            {menuOpen ? <X size={16} /> : <MoreHorizontal size={16} />}
          </button>
        </div>
      </div>
    </div>
  );
}
