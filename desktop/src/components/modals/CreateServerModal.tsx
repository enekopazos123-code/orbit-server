import { useState, type FormEvent } from "react";
import { Rocket, Server, Sparkles } from "lucide-react";
import { useChatStore } from "../../store/chat";
import { getErrorMessage } from "../../lib/utils";
import { Modal } from "../ui/Modal";
import { Spinner } from "../ui/Spinner";
import { OrbitMark } from "../ui/Brand";

export function CreateServerModal({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const createServer = useChatStore((state) => state.createServer);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (name.trim().length < 2) {
      setError("El nombre debe tener al menos 2 caracteres.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await createServer(name.trim());
      onClose();
    } catch (caught) {
      setError(getErrorMessage(caught));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      title="Crea tu servidor"
      subtitle="Un espacio propio para tu comunidad, tu equipo o tus amigos."
      onClose={onClose}
      size="sm"
    >
      <form className="modal-form" onSubmit={submit}>
        <div className="create-server-preview">
          <div className="create-server-art">
            <OrbitMark size={62} />
          </div>
          <div>
            <span className="eyebrow-mini">
              <Sparkles size={12} />
              Nuevo espacio
            </span>
            <strong>{name.trim() || "Tu nuevo servidor"}</strong>
            <p>Incluye canales de texto y voz listos para usar.</p>
          </div>
        </div>

        <label className="field">
          <span className="field-label">Nombre del servidor</span>
          <span className="input-with-icon">
            <Server size={17} />
            <input
              className="input"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Por ejemplo: La tripulación"
              maxLength={48}
              autoFocus
              required
            />
          </span>
        </label>

        {error && <div className="form-error">{error}</div>}

        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancelar
          </button>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={submitting || name.trim().length < 2}
          >
            {submitting ? <Spinner size={16} /> : <Rocket size={16} />}
            {submitting ? "Creando…" : "Crear servidor"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
