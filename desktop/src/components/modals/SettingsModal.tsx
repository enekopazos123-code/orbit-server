import { useEffect, useRef, useState, type ChangeEvent } from "react";
import {
  Bell,
  Check,
  Copy,
  ImagePlus,
  LogOut,
  Palette,
  Server,
  Sparkles,
  Trash2,
  User as UserIcon,
  Volume2,
} from "lucide-react";
import { mediaUrl, uploadFile } from "../../lib/api";
import {
  accents,
  applyAccent,
  applyReduceMotion,
  getAccent,
  getReduceMotion,
  setSoundEnabled,
  soundEnabled,
  type AccentName,
} from "../../lib/preferences";
import { useAuthStore } from "../../store/auth";
import { useChatStore } from "../../store/chat";
import { useUiStore } from "../../store/ui";
import {
  cn,
  fallbackCopy,
  formatBytes,
  formatDateTime,
  getErrorMessage,
  presenceStatus,
  statusLabel,
} from "../../lib/utils";
import type { PreferredStatus } from "../../types";
import { Avatar } from "../ui/Avatar";
import { Modal } from "../ui/Modal";
import { Spinner } from "../ui/Spinner";

type Tab = "profile" | "appearance" | "account";

const TABS: Array<{ id: Tab; label: string; icon: typeof UserIcon }> = [
  { id: "profile", label: "Mi perfil", icon: UserIcon },
  { id: "appearance", label: "Apariencia", icon: Palette },
  { id: "account", label: "Cuenta y servidor", icon: Server },
];

export function SettingsModal({
  initialTab,
  onClose,
}: {
  initialTab?: Tab;
  onClose: () => void;
}) {
  const user = useChatStore((state) => state.currentUser);
  const updateProfile = useChatStore((state) => state.updateProfile);
  const logout = useAuthStore((state) => state.logout);
  const serverUrl = useAuthStore((state) => state.serverUrl);
  const config = useAuthStore((state) => state.config);
  const toast = useUiStore((state) => state.toast);

  const [tab, setTab] = useState<Tab>(initialTab ?? "profile");
  const [displayName, setDisplayName] = useState(user?.displayName ?? "");
  const [bio, setBio] = useState(user?.bio ?? "");
  const [customStatus, setCustomStatus] = useState(user?.customStatus ?? "");
  const [preferredStatus, setPreferredStatus] = useState<PreferredStatus>(
    user?.preferredStatus ?? "online",
  );
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const maxUploadMb = config?.maxUploadMb ?? 25;

  const [accent, setAccent] = useState<AccentName>(getAccent());
  const [reducedMotion, setReducedMotion] = useState(getReduceMotion());
  const [sounds, setSounds] = useState(soundEnabled());

  useEffect(() => {
    if (!user) return;
    setDisplayName(user.displayName);
    setBio(user.bio);
    setCustomStatus(user.customStatus);
    setPreferredStatus(user.preferredStatus);
  }, [user]);

  const dirty =
    user &&
    (displayName.trim() !== user.displayName ||
      bio.trim() !== user.bio ||
      customStatus.trim() !== user.customStatus ||
      preferredStatus !== user.preferredStatus);

  const saveProfile = async () => {
    if (!displayName.trim()) {
      setError("El nombre visible no puede estar vacío.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await updateProfile({
        displayName: displayName.trim(),
        bio: bio.trim(),
        customStatus: customStatus.trim(),
        preferredStatus,
      });
      setSaved(true);
      toast({ kind: "success", title: "Perfil actualizado" });
      window.setTimeout(() => setSaved(false), 2200);
    } catch (caught) {
      setError(getErrorMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  const onAvatarSelected = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > maxUploadMb * 1024 * 1024) {
      toast({
        kind: "error",
        title: "Imagen demasiado grande",
        description: `El límite es de ${maxUploadMb} MB (${formatBytes(file.size)}).`,
      });
      return;
    }
    setUploading(true);
    setError(null);
    try {
      const uploaded = await uploadFile(file);
      await updateProfile({ avatarUrl: uploaded.url });
      toast({ kind: "success", title: "Foto de perfil actualizada" });
    } catch (caught) {
      toast({
        kind: "error",
        title: "No se pudo actualizar la foto",
        description: getErrorMessage(caught),
      });
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const removeAvatar = async () => {
    setUploading(true);
    try {
      await updateProfile({ avatarUrl: null });
      toast({ kind: "success", title: "Foto eliminada" });
    } catch (caught) {
      setError(getErrorMessage(caught));
    } finally {
      setUploading(false);
    }
  };

  if (!user) return null;
  const status = presenceStatus({ ...user, preferredStatus }, { [user.id]: true });

  return (
    <Modal
      title="Ajustes"
      subtitle="Haz de Orbit tu sitio."
      onClose={onClose}
      size="lg"
      className="settings-modal"
    >
      <div className="settings-layout">
        <nav className="settings-nav">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              className={cn("settings-nav-item", tab === id && "active")}
              onClick={() => {
                setTab(id);
                setError(null);
              }}
            >
              <Icon size={17} />
              <span>{label}</span>
            </button>
          ))}
          <div className="settings-nav-footer">
            <span className="settings-user-mini">
              <Avatar user={user} size={30} />
              <span>
                <strong>{user.displayName}</strong>
                <small>@{user.username}</small>
              </span>
            </span>
          </div>
        </nav>

        <div className="settings-content">
          {tab === "profile" && (
            <div className="settings-panel">
              <header className="settings-panel-header">
                <h3>Mi perfil</h3>
                <p>Así te verán las demás personas en tus servidores y conversaciones.</p>
              </header>

              <div className="settings-avatar-row">
                <div className="settings-avatar-preview">
                  <Avatar user={user} size={76} status={status} showStatus />
                  {uploading && (
                    <span className="settings-avatar-loading">
                      <Spinner size={20} />
                    </span>
                  )}
                </div>
                <div className="settings-avatar-actions">
                  <div className="settings-avatar-buttons">
                    <button
                      className="btn btn-secondary btn-sm"
                      onClick={() => fileRef.current?.click()}
                      disabled={uploading}
                    >
                      <ImagePlus size={15} />
                      Cambiar foto
                    </button>
                    {user.avatarUrl && (
                      <button
                        className="btn btn-ghost btn-sm danger-text"
                        onClick={() => void removeAvatar()}
                        disabled={uploading}
                      >
                        <Trash2 size={15} />
                        Quitar
                      </button>
                    )}
                  </div>
                  <p>PNG, JPG o GIF. Máximo {maxUploadMb} MB.</p>
                  <input
                    ref={fileRef}
                    type="file"
                    hidden
                    accept="image/png,image/jpeg,image/gif,image/webp"
                    onChange={(event) => void onAvatarSelected(event)}
                  />
                </div>
              </div>

              <div className="settings-grid">
                <label className="field">
                  <span className="field-label">Nombre visible</span>
                  <input
                    className="input"
                    value={displayName}
                    onChange={(event) => setDisplayName(event.target.value)}
                    maxLength={40}
                  />
                </label>
                <label className="field">
                  <span className="field-label">Nombre de usuario</span>
                  <span className="input-with-icon">
                    <span className="input-prefix">@</span>
                    <input className="input" value={user.username} disabled />
                  </span>
                </label>
              </div>

              <label className="field">
                <span className="field-label">
                  Estado personalizado <span className="field-optional">(opcional)</span>
                </span>
                <input
                  className="input"
                  value={customStatus}
                  onChange={(event) => setCustomStatus(event.target.value)}
                  placeholder="¿Qué estás haciendo? Por ejemplo: Construyendo algo grande"
                  maxLength={80}
                />
                <span className="field-help">{customStatus.length}/80</span>
              </label>

              <label className="field">
                <span className="field-label">
                  Biografía <span className="field-optional">(opcional)</span>
                </span>
                <textarea
                  className="input textarea"
                  value={bio}
                  onChange={(event) => setBio(event.target.value)}
                  placeholder="Cuenta algo sobre ti al resto de la órbita…"
                  maxLength={200}
                  rows={3}
                />
                <span className="field-help">{bio.length}/200</span>
              </label>

              <div className="field">
                <span className="field-label">Disponibilidad</span>
                <div className="presence-picker">
                  {(["online", "idle", "dnd"] as const).map((value) => (
                    <button
                      key={value}
                      type="button"
                      className={cn("presence-option", preferredStatus === value && "active")}
                      onClick={() => setPreferredStatus(value)}
                    >
                      <span className={`status-dot status-${value}`} />
                      {statusLabel(value)}
                    </button>
                  ))}
                </div>
              </div>

              {error && <div className="form-error">{error}</div>}

              <div className="settings-save-row">
                <span className={cn("settings-saved", saved && "visible")}>
                  <Check size={14} /> Guardado
                </span>
                <button
                  className="btn btn-primary"
                  onClick={() => void saveProfile()}
                  disabled={saving || !dirty}
                >
                  {saving ? <Spinner size={16} /> : <Check size={16} />}
                  {saving ? "Guardando…" : "Guardar cambios"}
                </button>
              </div>
            </div>
          )}

          {tab === "appearance" && (
            <div className="settings-panel">
              <header className="settings-panel-header">
                <h3>Apariencia</h3>
                <p>Elige el color de tu órbita y cómo se siente la aplicación.</p>
              </header>

              <div className="settings-section">
                <div className="settings-section-title">
                  <Palette size={16} />
                  Color de acento
                </div>
                <div className="accent-grid">
                  {accents.map((option) => (
                    <button
                      key={option.id}
                      className={cn("accent-card", accent === option.id && "active")}
                      onClick={() => {
                        setAccent(option.id);
                        applyAccent(option.id);
                      }}
                    >
                      <span
                        className="accent-swatch"
                        style={{
                          background: `linear-gradient(135deg, ${option.colors[0]}, ${option.colors[1]})`,
                        }}
                      />
                      <span>{option.label}</span>
                      {accent === option.id && <Check size={15} className="accent-check" />}
                    </button>
                  ))}
                </div>
              </div>

              <div className="settings-toggle-list">
                <div className="settings-toggle-row">
                  <span className="settings-toggle-icon">
                    <Sparkles size={17} />
                  </span>
                  <div>
                    <strong>Reducir animaciones</strong>
                    <p>Desactiva transiciones y efectos de movimiento.</p>
                  </div>
                  <button
                    role="switch"
                    aria-checked={reducedMotion}
                    className={cn("switch", reducedMotion && "on")}
                    onClick={() => {
                      const next = !reducedMotion;
                      setReducedMotion(next);
                      applyReduceMotion(next);
                    }}
                  >
                    <span />
                  </button>
                </div>

                <div className="settings-toggle-row">
                  <span className="settings-toggle-icon">
                    <Volume2 size={17} />
                  </span>
                  <div>
                    <strong>Sonidos</strong>
                    <p>Tonos suaves al recibir mensajes y llamadas.</p>
                  </div>
                  <button
                    role="switch"
                    aria-checked={sounds}
                    className={cn("switch", sounds && "on")}
                    onClick={() => {
                      const next = !sounds;
                      setSounds(next);
                      setSoundEnabled(next);
                    }}
                  >
                    <span />
                  </button>
                </div>
              </div>

              <div className="settings-preview">
                <span className="eyebrow-mini">
                  <Bell size={12} />
                  Vista previa
                </span>
                <div className="settings-preview-toast">
                  <span className="settings-preview-avatar">
                    <Avatar user={user} size={30} />
                  </span>
                  <div>
                    <strong>{user.displayName}</strong>
                    <span>Así se verá una notificación de mensaje.</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === "account" && (
            <div className="settings-panel">
              <header className="settings-panel-header">
                <h3>Cuenta y servidor</h3>
                <p>Información de tu sesión y del servidor al que estás conectado.</p>
              </header>

              <div className="settings-account-card">
                <Avatar user={user} size={48} />
                <div>
                  <strong>{user.displayName}</strong>
                  <span>@{user.username}</span>
                  <small>En Orbit desde el {formatDateTime(user.createdAt).split(",")[0]}</small>
                </div>
              </div>

              <div className="settings-info-list">
                <div className="settings-info-row">
                  <span>Servidor</span>
                  <strong>
                    {config?.name ?? "Orbit"} {config?.version ?? ""}
                  </strong>
                </div>
                <div className="settings-info-row">
                  <span>Dirección</span>
                  <button
                    className="settings-copy"
                    onClick={() => {
                      void fallbackCopy(serverUrl);
                      toast({ kind: "success", title: "Dirección copiada", description: serverUrl });
                    }}
                  >
                    {serverUrl}
                    <Copy size={13} />
                  </button>
                </div>
                <div className="settings-info-row">
                  <span>Identificador</span>
                  <code>{user.id}</code>
                </div>
                <div className="settings-info-row">
                  <span>Sesión</span>
                  <strong className="online-text">
                    <span className="connection-dot connected" />
                    Activa
                  </strong>
                </div>
              </div>

              <div className="settings-danger-zone">
                <div>
                  <strong>Cerrar sesión</strong>
                  <p>Se cerrará tu sesión en este dispositivo. Tus mensajes seguirán en el servidor.</p>
                </div>
                <button
                  className="btn btn-secondary"
                  onClick={() => {
                    logout();
                    onClose();
                  }}
                >
                  <LogOut size={16} />
                  Cerrar sesión
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
