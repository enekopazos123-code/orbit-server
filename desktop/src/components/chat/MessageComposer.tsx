import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from "react";
import {
  FileUp,
  ImagePlus,
  Paperclip,
  Send,
  Smile,
  UploadCloud,
  X,
} from "lucide-react";
import { mediaUrl, uploadFile } from "../../lib/api";
import { useAuthStore } from "../../store/auth";
import { useChatStore } from "../../store/chat";
import { useUiStore } from "../../store/ui";
import { cn, formatBytes, getErrorMessage } from "../../lib/utils";
import type { Attachment, ConversationType, Message } from "../../types";
import { Spinner } from "../ui/Spinner";

const EMOJIS = [
  "😀", "😂", "🥹", "😍", "🤔", "😎", "🙌", "👏", "🔥", "✨",
  "🎉", "💜", "💙", "🚀", "🌌", "🪐", "⭐", "☕", "🍕", "🎮",
  "🎧", "📷", "📎", "✅", "❌", "👀", "🤝", "💡", "🫡", "😴",
];

const MAX_MESSAGE_LENGTH = 4000;

export function MessageComposer({
  type,
  id,
  replyTo,
  onCancelReply,
  placeholder,
}: {
  type: ConversationType;
  id: string;
  replyTo: Message | null;
  onCancelReply: () => void;
  placeholder: string;
}) {
  const [content, setContent] = useState("");
  const [attachment, setAttachment] = useState<Attachment | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [sending, setSending] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const typingTimer = useRef<number | null>(null);
  const typingActive = useRef(false);
  const dragDepth = useRef(0);

  const sendMessage = useChatStore((state) => state.sendMessage);
  const sendTyping = useChatStore((state) => state.sendTyping);
  const config = useAuthStore((state) => state.config);
  const toast = useUiStore((state) => state.toast);

  const maxUploadMb = config?.maxUploadMb ?? 25;
  const key = `${type}:${id}`;

  const stopTyping = () => {
    if (typingTimer.current) {
      window.clearTimeout(typingTimer.current);
      typingTimer.current = null;
    }
    if (typingActive.current) {
      typingActive.current = false;
      sendTyping(type, id, false);
    }
  };

  const signalTyping = () => {
    if (!typingActive.current) {
      typingActive.current = true;
      sendTyping(type, id, true);
    }
    if (typingTimer.current) window.clearTimeout(typingTimer.current);
    typingTimer.current = window.setTimeout(() => {
      typingActive.current = false;
      typingTimer.current = null;
      sendTyping(type, id, false);
    }, 2600);
  };

  useEffect(() => {
    setContent("");
    setAttachment(null);
    setUploadProgress(null);
    setEmojiOpen(false);
    stopTyping();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => {
    if (replyTo) textareaRef.current?.focus();
  }, [replyTo]);

  useEffect(() => {
    return () => {
      stopTyping();
      if (typingTimer.current) window.clearTimeout(typingTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const resize = () => {
    const node = textareaRef.current;
    if (!node) return;
    node.style.height = "0px";
    node.style.height = `${Math.min(180, Math.max(24, node.scrollHeight))}px`;
  };

  useEffect(() => {
    resize();
  }, [content]);

  const acceptFile = async (file: File) => {
    if (file.size > maxUploadMb * 1024 * 1024) {
      toast({
        kind: "error",
        title: "Archivo demasiado grande",
        description: `El límite es de ${maxUploadMb} MB por archivo.`,
      });
      return;
    }
    setUploadProgress(0);
    try {
      const uploaded = await uploadFile(file, (percentage) => setUploadProgress(percentage));
      setAttachment(uploaded);
      toast({
        kind: "success",
        title: "Archivo listo",
        description: `${uploaded.name} (${formatBytes(uploaded.size)}) se enviará con el mensaje.`,
      });
    } catch (error) {
      toast({
        kind: "error",
        title: "No se pudo subir el archivo",
        description: getErrorMessage(error),
      });
    } finally {
      setUploadProgress(null);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const onFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) void acceptFile(file);
  };

  const submit = async () => {
    const clean = content.trim();
    if ((!clean && !attachment) || sending || uploadProgress !== null) return;

    setSending(true);
    stopTyping();
    try {
      await sendMessage(type, id, {
        content: clean,
        uploadId: attachment?.id ?? null,
        replyToId: replyTo?.id ?? null,
      });
      setContent("");
      setAttachment(null);
      setEmojiOpen(false);
      onCancelReply();
      requestAnimationFrame(() => {
        resize();
        textareaRef.current?.focus();
      });
    } catch (error) {
      toast({
        kind: "error",
        title: "No se pudo enviar el mensaje",
        description: getErrorMessage(error),
      });
    } finally {
      setSending(false);
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void submit();
    }
  };

  const insertEmoji = (emoji: string) => {
    const node = textareaRef.current;
    if (!node) {
      setContent((value) => value + emoji);
      return;
    }
    const start = node.selectionStart ?? content.length;
    const end = node.selectionEnd ?? content.length;
    const next = `${content.slice(0, start)}${emoji}${content.slice(end)}`;
    setContent(next.slice(0, MAX_MESSAGE_LENGTH));
    requestAnimationFrame(() => {
      node.focus();
      const cursor = Math.min(next.length, MAX_MESSAGE_LENGTH);
      node.setSelectionRange(cursor, cursor);
      resize();
    });
  };

  const imageUrl = attachment?.kind === "image" ? mediaUrl(attachment.url) : null;
  const canSend = Boolean(content.trim() || attachment) && !sending && uploadProgress === null;

  return (
    <div
      className={cn("composer-wrap", dragging && "composer-dragging")}
      onDragEnter={(event) => {
        event.preventDefault();
        dragDepth.current += 1;
        if (event.dataTransfer.types.includes("Files")) setDragging(true);
      }}
      onDragOver={(event) => {
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
      }}
      onDragLeave={(event) => {
        event.preventDefault();
        dragDepth.current = Math.max(0, dragDepth.current - 1);
        if (dragDepth.current === 0) setDragging(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        dragDepth.current = 0;
        setDragging(false);
        const file = event.dataTransfer.files?.[0];
        if (file) void acceptFile(file);
      }}
    >
      {dragging && (
        <div className="composer-dropzone">
          <UploadCloud size={26} />
          <span>Suelta el archivo para adjuntarlo</span>
        </div>
      )}

      {replyTo && (
        <div className="composer-reply">
          <span className="composer-reply-line" />
          <div className="composer-reply-copy">
            <span>
              Respondiendo a <strong>{replyTo.author.displayName}</strong>
            </span>
            <p>{replyTo.content || "Mensaje con archivo"}</p>
          </div>
          <button className="icon-btn" onClick={onCancelReply} aria-label="Cancelar respuesta">
            <X size={16} />
          </button>
        </div>
      )}

      {attachment && (
        <div className="composer-attachment">
          {imageUrl ? (
            <img src={imageUrl} alt="" className="composer-attachment-thumb" />
          ) : (
            <span className="composer-attachment-icon">
              <FileUp size={18} />
            </span>
          )}
          <div className="composer-attachment-copy">
            <strong>{attachment.name}</strong>
            <span>{formatBytes(attachment.size)}</span>
          </div>
          <button
            className="icon-btn"
            onClick={() => setAttachment(null)}
            aria-label="Quitar archivo"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {uploadProgress !== null && (
        <div className="composer-upload">
          <div className="composer-upload-top">
            <span>
              <UploadCloud size={15} /> Subiendo archivo…
            </span>
            <span>{uploadProgress}%</span>
          </div>
          <div className="progress-track">
            <span style={{ width: `${uploadProgress}%` }} />
          </div>
        </div>
      )}

      <div className="composer">
        <button
          className="composer-action composer-plus"
          onClick={() => fileRef.current?.click()}
          data-tooltip="Adjuntar archivo"
          data-tooltip-pos="top"
          aria-label="Adjuntar archivo"
          disabled={uploadProgress !== null}
        >
          <Paperclip size={19} />
        </button>
        <input
          ref={fileRef}
          type="file"
          hidden
          onChange={onFileChange}
          accept="image/*,video/*,audio/*,.pdf,.zip,.rar,.7z,.txt,.md,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.json,.csv"
        />

        <div className="composer-input-wrap">
          <textarea
            ref={textareaRef}
            className="composer-input"
            value={content}
            onChange={(event) => {
              setContent(event.target.value.slice(0, MAX_MESSAGE_LENGTH));
              resize();
              signalTyping();
            }}
            onBlur={stopTyping}
            onKeyDown={onKeyDown}
            onPaste={(event) => {
              const file = event.clipboardData.files?.[0];
              if (file) {
                event.preventDefault();
                void acceptFile(file);
              }
            }}
            placeholder={placeholder}
            rows={1}
            maxLength={MAX_MESSAGE_LENGTH}
            spellCheck
          />
          <div className="composer-hint">
            <span>
              <strong>Enter</strong> enviar · <strong>Shift + Enter</strong> salto de línea
            </span>
            {content.length > MAX_MESSAGE_LENGTH - 300 && (
              <span className={content.length >= MAX_MESSAGE_LENGTH ? "limit" : ""}>
                {content.length}/{MAX_MESSAGE_LENGTH}
              </span>
            )}
          </div>
        </div>

        <div className="composer-actions">
          <div className="composer-emoji-wrap">
            <button
              className={cn("composer-action", emojiOpen && "active")}
              onClick={() => setEmojiOpen((open) => !open)}
              data-tooltip="Emojis"
              data-tooltip-pos="top"
              aria-label="Emojis"
            >
              <Smile size={19} />
            </button>
            {emojiOpen && (
              <>
                <button
                  className="menu-dismiss"
                  aria-label="Cerrar emojis"
                  onClick={() => setEmojiOpen(false)}
                />
                <div className="emoji-picker">
                  <div className="emoji-picker-heading">Emojis rápidos</div>
                  <div className="emoji-grid">
                    {EMOJIS.map((emoji) => (
                      <button key={emoji} onClick={() => insertEmoji(emoji)}>
                        {emoji}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>

          <button
            className="composer-action composer-image"
            onClick={() => fileRef.current?.click()}
            data-tooltip="Enviar una imagen"
            data-tooltip-pos="top"
            aria-label="Enviar una imagen"
            disabled={uploadProgress !== null}
          >
            <ImagePlus size={19} />
          </button>

          <button
            className={cn("composer-send", canSend && "ready")}
            onClick={() => void submit()}
            disabled={!canSend}
            aria-label="Enviar mensaje"
          >
            {sending ? <Spinner size={17} /> : <Send size={17} />}
          </button>
        </div>
      </div>
    </div>
  );
}
