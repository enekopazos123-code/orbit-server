import { useState, type FormEvent } from "react";
import {
  AtSign,
  Check,
  ChevronDown,
  Eye,
  EyeOff,
  Globe2,
  Lock,
  Mail,
  MessageCircle,
  PhoneCall,
  Server,
  Shield,
  User as UserIcon,
  WifiOff,
  X,
} from "lucide-react";
import { useAuthStore } from "../../store/auth";
import { getErrorMessage } from "../../lib/utils";
import { Spinner } from "../ui/Spinner";
import { BrandLockup, OrbitMark, Wordmark } from "../ui/Brand";

type Mode = "login" | "register";

export function AuthScreen() {
  const {
    login,
    register,
    serverUrl,
    config,
    connectionError,
    checkServer,
    status,
  } = useAuthStore();

  const [mode, setMode] = useState<Mode>("login");
  const [identifier, setIdentifier] = useState("");
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [serverPanelOpen, setServerPanelOpen] = useState(false);
  const [serverDraft, setServerDraft] = useState(serverUrl);
  const [serverCheck, setServerCheck] = useState<"idle" | "checking" | "ok" | "error">("idle");
  const [serverMessage, setServerMessage] = useState<string | null>(null);

  const isRegister = mode === "register";
  const connected = Boolean(config) && !connectionError;

  const switchMode = (next: Mode) => {
    setMode(next);
    setError(null);
  };

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);

    if (isRegister) {
      if (!email.trim() || !username.trim() || !password) {
        setError("Completa todos los campos obligatorios.");
        return;
      }
      if (password.length < 8) {
        setError("La contraseña debe tener al menos 8 caracteres.");
        return;
      }
      if (!/^[a-zA-Z0-9_.]{3,24}$/.test(username.trim())) {
        setError("El usuario debe tener entre 3 y 24 caracteres: letras, números, puntos o guiones bajos.");
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
        setError("Escribe un correo electrónico válido.");
        return;
      }
    } else if (!identifier.trim() || !password) {
      setError("Escribe tu correo o usuario y tu contraseña.");
      return;
    }

    setSubmitting(true);
    try {
      if (isRegister) {
        await register({
          email: email.trim(),
          username: username.trim(),
          displayName: displayName.trim() || username.trim(),
          password,
        });
      } else {
        await login(identifier.trim(), password);
      }
    } catch (caught) {
      setError(getErrorMessage(caught));
    } finally {
      setSubmitting(false);
    }
  };

  const onCheckServer = async () => {
    setServerCheck("checking");
    setServerMessage(null);
    try {
      const nextConfig = await checkServer(serverDraft);
      setServerCheck("ok");
      setServerMessage(`${nextConfig.name} ${nextConfig.version} · conexión correcta`);
      setError(null);
    } catch (caught) {
      setServerCheck("error");
      setServerMessage(getErrorMessage(caught));
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-aurora auth-aurora-one" />
      <div className="auth-aurora auth-aurora-two" />
      <section className="auth-showcase">
        <BrandLockup />
        <div className="auth-showcase-copy">
          <span className="eyebrow">
            <span className="eyebrow-dot" />
            Tu comunidad. En órbita.
          </span>
          <h1>
            Conversaciones que
            <br />
            <span>gravitan contigo.</span>
          </h1>
          <p>
            Crea tu espacio, reúne a tu gente y pasa de un mensaje a una llamada
            sin salir de la órbita.
          </p>
          <div className="auth-features">
            <div>
              <MessageCircle size={18} />
              <span>Chat en tiempo real con canales y mensajes directos.</span>
            </div>
            <div>
              <PhoneCall size={18} />
              <span>Llamadas de voz y vídeo con pantalla compartida.</span>
            </div>
            <div>
              <Shield size={18} />
              <span>Tu instancia, tus datos. Sin algoritmos en medio.</span>
            </div>
          </div>
        </div>
        <div className="auth-orbit-art" aria-hidden="true">
          <div className="auth-orbit-glow" />
          <div className="auth-orbit-ring auth-orbit-ring-one">
            <span className="auth-satellite auth-satellite-one" />
          </div>
          <div className="auth-orbit-ring auth-orbit-ring-two">
            <span className="auth-satellite auth-satellite-two" />
          </div>
          <div className="auth-orbit-ring auth-orbit-ring-three" />
          <div className="auth-orbit-core">
            <OrbitMark size={118} withBackground={false} />
          </div>
        </div>
        <footer className="auth-showcase-footer">
          <span>Construido con Tauri · WebRTC</span>
          <span className="auth-version">v1.0</span>
        </footer>
      </section>

      <section className="auth-form-side">
        <div className="auth-mobile-brand">
          <OrbitMark size={38} />
          <Wordmark />
        </div>

        <div className="auth-card">
          <div className="auth-card-top">
            <div className="auth-heading">
              <h2>{isRegister ? "Crea tu cuenta" : "Bienvenido de nuevo"}</h2>
              <p>
                {isRegister
                  ? "Tu espacio privado y tu comunidad te esperan."
                  : "Inicia sesión y vuelve a tu órbita."}
              </p>
            </div>
            <div className="auth-tabs" role="tablist" aria-label="Acceso">
              <button
                type="button"
                className={!isRegister ? "active" : ""}
                onClick={() => switchMode("login")}
                role="tab"
                aria-selected={!isRegister}
              >
                Entrar
              </button>
              <button
                type="button"
                className={isRegister ? "active" : ""}
                onClick={() => switchMode("register")}
                role="tab"
                aria-selected={isRegister}
              >
                Registrarme
              </button>
            </div>
          </div>

          {!connected && (
            <div className="auth-alert auth-alert-warning">
              <WifiOff size={17} />
              <span>
                {connectionError
                  ? connectionError
                  : "No se pudo conectar con el servidor. Revisa su dirección."}
              </span>
            </div>
          )}

          {error && (
            <div className="auth-alert auth-alert-error">
              <X size={17} />
              <span>{error}</span>
            </div>
          )}

          <form className="auth-form" onSubmit={onSubmit}>
            {isRegister ? (
              <>
                <label className="field">
                  <span className="field-label">Correo electrónico</span>
                  <span className="input-with-icon">
                    <Mail size={17} />
                    <input
                      type="email"
                      className="input"
                      placeholder="tu@correo.com"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      autoComplete="email"
                      required
                    />
                  </span>
                </label>
                <div className="auth-field-grid">
                  <label className="field">
                    <span className="field-label">Nombre de usuario</span>
                    <span className="input-with-icon">
                      <AtSign size={17} />
                      <input
                        type="text"
                        className="input"
                        placeholder="tu_usuario"
                        value={username}
                        onChange={(event) => setUsername(event.target.value)}
                        autoComplete="username"
                        maxLength={24}
                        required
                      />
                    </span>
                  </label>
                  <label className="field">
                    <span className="field-label">Nombre visible</span>
                    <span className="input-with-icon">
                      <UserIcon size={17} />
                      <input
                        type="text"
                        className="input"
                        placeholder="¿Cómo te llamamos?"
                        value={displayName}
                        onChange={(event) => setDisplayName(event.target.value)}
                        autoComplete="name"
                        maxLength={40}
                      />
                    </span>
                  </label>
                </div>
              </>
            ) : (
              <label className="field">
                <span className="field-label">Correo o nombre de usuario</span>
                <span className="input-with-icon">
                  <UserIcon size={17} />
                  <input
                    type="text"
                    className="input"
                    placeholder="tu@correo.com o tu_usuario"
                    value={identifier}
                    onChange={(event) => setIdentifier(event.target.value)}
                    autoComplete="username"
                    autoFocus
                    required
                  />
                </span>
              </label>
            )}

            <label className="field">
              <span className="field-label-row">
                <span className="field-label">Contraseña</span>
                {!isRegister && <span className="field-hint">Mínimo 8 caracteres</span>}
              </span>
              <span className="input-with-icon input-with-action">
                <Lock size={17} />
                <input
                  type={showPassword ? "text" : "password"}
                  className="input"
                  placeholder={isRegister ? "Crea una contraseña segura" : "Tu contraseña"}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  autoComplete={isRegister ? "new-password" : "current-password"}
                  minLength={isRegister ? 8 : undefined}
                  required
                />
                <button
                  type="button"
                  className="input-action"
                  onClick={() => setShowPassword((value) => !value)}
                  aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                >
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </span>
            </label>

            <button className="btn btn-primary auth-submit" type="submit" disabled={submitting}>
              {submitting ? (
                <>
                  <Spinner size={17} />
                  {isRegister ? "Creando tu órbita…" : "Entrando…"}
                </>
              ) : (
                <>
                  {isRegister ? "Crear mi cuenta" : "Entrar en Orbit"}
                  <span className="btn-arrow">→</span>
                </>
              )}
            </button>
          </form>

          <p className="auth-switch">
            {isRegister ? "¿Ya tienes cuenta?" : "¿Es tu primera vez aquí?"}{" "}
            <button
              type="button"
              onClick={() => switchMode(isRegister ? "login" : "register")}
            >
              {isRegister ? "Inicia sesión" : "Crea una cuenta"}
            </button>
          </p>

          <div className="auth-server">
            <button
              type="button"
              className="auth-server-toggle"
              onClick={() => {
                setServerPanelOpen((value) => !value);
                setServerDraft(serverUrl);
                setServerCheck("idle");
                setServerMessage(null);
              }}
              aria-expanded={serverPanelOpen}
            >
              <span className={`connection-dot ${connected ? "connected" : "disconnected"}`} />
              <Server size={15} />
              <span className="auth-server-url">{serverUrl.replace(/^https?:\/\//, "")}</span>
              <span className={connected ? "auth-server-state" : "auth-server-state offline"}>
                {connected ? (config ? `${config.name} ${config.version}` : "Conectado") : "Sin conexión"}
              </span>
              <ChevronDown
                size={15}
                className={serverPanelOpen ? "chevron-open" : ""}
              />
            </button>

            {serverPanelOpen && (
              <div className="auth-server-panel">
                <label className="field">
                  <span className="field-label">Dirección del servidor</span>
                  <span className="input-with-icon">
                    <Globe2 size={17} />
                    <input
                      className="input"
                      value={serverDraft}
                      onChange={(event) => {
                        setServerDraft(event.target.value);
                        setServerCheck("idle");
                        setServerMessage(null);
                      }}
                      placeholder="http://192.168.1.20:4000"
                      spellCheck={false}
                    />
                  </span>
                </label>
                <div className="auth-server-actions">
                  <p>
                    Si alguien de tu grupo aloja Orbit, escribe su IP o dominio para
                    conectaros a la misma comunidad.
                  </p>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={onCheckServer}
                    disabled={serverCheck === "checking"}
                  >
                    {serverCheck === "checking" ? <Spinner size={15} /> : <Check size={15} />}
                    Probar
                  </button>
                </div>
                {serverMessage && (
                  <div
                    className={`auth-server-message ${
                      serverCheck === "ok" ? "ok" : serverCheck === "error" ? "error" : ""
                    }`}
                  >
                    {serverMessage}
                  </div>
                )}
              </div>
            )}
          </div>

          <p className="auth-legal">
            Al continuar confirmas que este espacio es tuyo y de tu comunidad. Nada de
            anuncios, nada de rastreo.
          </p>
        </div>

        <div className="auth-form-footer">
          <span className={`connection-dot ${status === "authenticated" ? "connected" : ""}`} />
          <span>{status === "authenticated" ? "Sesión activa" : "Conexión cifrada con tu servidor"}</span>
        </div>
      </section>
    </div>
  );
}
