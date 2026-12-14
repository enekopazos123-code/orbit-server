import { useState, type FormEvent } from "react";
import { Hash, Plus, Volume2 } from "lucide-react";
import { useChatStore } from "../../store/chat";
import { cn, getErrorMessage } from "../../lib/utils";
import { Modal } from "../ui/Modal";
import { Spinner } from "../ui/Spinner";

export function CreateChannelModal({
  serverId,
  onClose,
}: {
  serverId: string;
  onClose: () => void;
}) {
  const [type, setType] = useState<"text" | "voice">("text");
  const [name, setName] = useState("");
  const [topic, setTopic] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const createChannel = useChatStore((state) => state.createChannel);
  const server = useChatStore((state) => state.servers.find((item) => item.id === serverId));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) {
      setError("Escribe un nombre para el canal.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await createChannel(serverId, {
        name: name.trim(),
        type,
        topic: type === "text" ? topic.trim() : undefined,
      });
      onClose();
    } catch (caught) {
      setError(getErrorMessage(caught));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      title="Crear un canal"
      subtitle={server ? `En ${server.name}` : undefined}
      onClose={onClose}
      size="sm"
    >
      <form className="modal-form" onSubmit={submit}>
        <div className="channel-type-picker">
          <button
            type="button"
            className={cn("channel-type-card", type === "text" && "active")}
            onClick={() => setType("text")}
          >
            <span className="channel-type-icon">
              <Hash size={20} />
            </span>
            <span>
              <strong>Texto</strong>
              <small>Mensajes, enlaces y archivos</small>
            </span>
          </button>
          <button
            type="button"
            className={cn("channel-type-card", type === "voice" && "active")}
            onClick={() => setType("voice")}
          >
            <span className="channel-type-icon voice">
              <Volume2 size={20} />
            </span>
            <span>
              <strong>Voz</strong>
              <small>Conversaciones en directo</small>
            </span>
          </button>
        </div>

        <label className="field">
          <span className="field-label">Nombre del canal</span>
          <span className="input-with-icon">
            {type === "text" ? <Hash size={17} /> : <Volume2 size={17} />}
            <input
              className="input"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={type === "text" ? "general" : "Sala principal"}
              maxLength={32}
              autoFocus
              required
            />
          </span>
        </label>

        {type === "text" && (
          <label className="field">
            <span className="field-label">
              Tema <span className="field-optional">(opcional)</span>
            </span>
            <input
              className="input"
              value={topic}
              onChange={(event) => setTopic(event.target.value)}
              placeholder="¿De qué se habla en este canal?"
              maxLength={160}
            />
          </label>
        )}

        {error && <div className="form-error">{error}</div>}

        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary" disabled={submitting || !name.trim()}>
            {submitting ? <Spinner size={16} /> : <Plus size={16} />}
            {submitting ? "Creando…" : "Crear canal"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
