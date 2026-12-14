import { useEffect, useState, type FormEvent } from "react";
import { Compass, Users } from "lucide-react";
import { api } from "../../lib/api";
import { useChatStore } from "../../store/chat";
import { getErrorMessage } from "../../lib/utils";
import { Avatar } from "../ui/Avatar";
import { Modal } from "../ui/Modal";
import { Spinner } from "../ui/Spinner";

interface InvitePreview {
  invite: {
    code: string;
    server: {
      id: string;
      name: string;
      iconUrl: string | null;
      memberCount: number;
    };
  };
}

export function JoinServerModal({ onClose }: { onClose: () => void }) {
  const [code, setCode] = useState("");
  const [preview, setPreview] = useState<InvitePreview["invite"] | null>(null);
  const [checking, setChecking] = useState(false);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const joinServer = useChatStore((state) => state.joinServer);

  useEffect(() => {
    const clean = code.trim();
    if (clean.length < 4) {
      setPreview(null);
      setError(null);
      return;
    }
    let cancelled = false;
    setChecking(true);
    const timer = window.setTimeout(async () => {
      try {
        const data = await api<InvitePreview>(
          `/api/invites/${encodeURIComponent(clean.toUpperCase())}`,
        );
        if (!cancelled) {
          setPreview(data.invite);
          setError(null);
        }
      } catch (caught) {
        if (!cancelled) {
          setPreview(null);
          setError(getErrorMessage(caught));
        }
      } finally {
        if (!cancelled) setChecking(false);
      }
    }, 450);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      setChecking(false);
    };
  }, [code]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!preview) return;
    setJoining(true);
    setError(null);
    try {
      await joinServer(preview.code);
      onClose();
    } catch (caught) {
      setError(getErrorMessage(caught));
    } finally {
      setJoining(false);
    }
  };

  return (
    <Modal
      title="Únete con una invitación"
      subtitle="Pega el código que te han compartido para entrar en su comunidad."
      onClose={onClose}
      size="sm"
    >
      <form className="modal-form" onSubmit={submit}>
        <label className="field">
          <span className="field-label">Código de invitación</span>
          <span className="input-with-icon">
            <Compass size={17} />
            <input
              className="input invite-input"
              value={code}
              onChange={(event) => setCode(event.target.value.toUpperCase())}
              placeholder="ORBIT"
              maxLength={24}
              autoFocus
              spellCheck={false}
            />
          </span>
        </label>

        {checking && (
          <div className="invite-checking">
            <Spinner size={16} />
            Buscando la invitación…
          </div>
        )}

        {preview && !checking && (
          <div className="invite-preview">
            <Avatar
              name={preview.server.name}
              src={preview.server.iconUrl}
              size={46}
              square
            />
            <div className="invite-preview-copy">
              <strong>{preview.server.name}</strong>
              <span>
                <Users size={13} />
                {preview.server.memberCount}{" "}
                {preview.server.memberCount === 1 ? "miembro" : "miembros"}
              </span>
            </div>
            <span className="invite-preview-code">{preview.code}</span>
          </div>
        )}

        {error && code.trim().length >= 4 && <div className="form-error">{error}</div>}

        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancelar
          </button>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={!preview || joining || checking}
          >
            {joining ? <Spinner size={16} /> : <Compass size={16} />}
            {joining ? "Entrando…" : "Unirme al servidor"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
