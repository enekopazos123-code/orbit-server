import { useEffect } from "react";
import { CloudOff, LogOut, RefreshCcw, WifiOff } from "lucide-react";
import { AuthScreen } from "./components/auth/AuthScreen";
import { AppShell } from "./components/layout/AppShell";
import { OrbitMark, Wordmark } from "./components/ui/Brand";
import { FullScreenLoader } from "./components/ui/Spinner";
import { Toasts } from "./components/ui/Toasts";
import { applyPreferences } from "./lib/preferences";
import { connectSocket } from "./lib/socket";
import { useAuthStore } from "./store/auth";
import { useChatStore } from "./store/chat";
import { useUiStore } from "./store/ui";
import { useVoiceStore } from "./store/voice";

function ErrorPanel({
  title,
  description,
  onRetry,
  onLogout,
  offline = false,
}: {
  title: string;
  description: string;
  onRetry: () => void;
  onLogout?: () => void;
  offline?: boolean;
}) {
  return (
    <div className="app-error-page">
      <div className="app-error-aurora" aria-hidden="true" />
      <div className="app-error-card">
        <div className="app-error-brand">
          <OrbitMark size={44} />
          <Wordmark />
        </div>
        <span className="app-error-icon">{offline ? <WifiOff size={26} /> : <CloudOff size={26} />}</span>
        <h1>{title}</h1>
        <p>{description}</p>
        <div className="app-error-actions">
          <button className="btn btn-primary" onClick={onRetry}>
            <RefreshCcw size={16} />
            Reintentar
          </button>
          {onLogout && (
            <button className="btn btn-ghost" onClick={onLogout}>
              <LogOut size={16} />
              Cerrar sesión
            </button>
          )}
        </div>
      </div>
      <Toasts />
    </div>
  );
}

export default function App() {
  const status = useAuthStore((state) => state.status);
  const token = useAuthStore((state) => state.token);
  const connectionError = useAuthStore((state) => state.connectionError);
  const initialize = useAuthStore((state) => state.initialize);
  const chatReady = useChatStore((state) => state.ready);
  const chatLoading = useChatStore((state) => state.loading);
  const chatError = useChatStore((state) => state.error);
  const retryBootstrap = useChatStore((state) => state.retryBootstrap);
  const toast = useUiStore((state) => state.toast);

  useEffect(() => {
    applyPreferences();
    void initialize();
  }, [initialize]);

  useEffect(() => {
    const onUnauthorized = () => {
      useVoiceStore.getState().reset();
      useChatStore.getState().reset();
      useAuthStore.getState().logout();
      toast({
        kind: "info",
        title: "Tu sesión ha caducado",
        description: "Vuelve a iniciar sesión para continuar.",
      });
    };
    window.addEventListener("orbit:unauthorized", onUnauthorized);
    return () => window.removeEventListener("orbit:unauthorized", onUnauthorized);
  }, [toast]);

  useEffect(() => {
    if (status !== "authenticated" || !token) return;

    useChatStore.getState().reset();
    useVoiceStore.getState().reset();

    const socket = connectSocket(token);
    const detachChat = useChatStore.getState().attachSocket(socket);
    const detachVoice = useVoiceStore.getState().attachSocket(socket);

    void useChatStore.getState().bootstrap();

    return () => {
      detachChat();
      detachVoice();
    };
  }, [status, token]);

  const logout = () => {
    useVoiceStore.getState().reset();
    useChatStore.getState().reset();
    useAuthStore.getState().logout();
  };

  if (status === "loading") {
    return <FullScreenLoader label="Conectando con tu servidor…" />;
  }

  if (status === "error") {
    return (
      <ErrorPanel
        offline
        title="No encontramos tu servidor"
        description={
          connectionError ??
          "Comprueba tu conexión y que el servidor de Orbit esté en marcha."
        }
        onRetry={() => void initialize()}
        onLogout={logout}
      />
    );
  }

  if (status !== "authenticated" || !token) {
    return <AuthScreen />;
  }

  if (chatError && !chatReady) {
    return (
      <ErrorPanel
        title="No se pudo cargar tu espacio"
        description={chatError}
        onRetry={() => void retryBootstrap()}
        onLogout={logout}
      />
    );
  }

  if (!chatReady) {
    return <FullScreenLoader label="Poniendo tus conversaciones en órbita…" />;
  }

  return <AppShell />;
}
