import { AlertCircle, CheckCircle2, Info, MessageSquare, Phone, X } from "lucide-react";
import { mediaUrl } from "../../lib/api";
import { initials } from "../../lib/utils";
import { useUiStore, type ToastKind } from "../../store/ui";

const icons: Record<ToastKind, typeof Info> = {
  info: Info,
  success: CheckCircle2,
  error: AlertCircle,
  message: MessageSquare,
  call: Phone,
};

export function Toasts() {
  const toasts = useUiStore((state) => state.toasts);
  const dismiss = useUiStore((state) => state.dismissToast);

  return (
    <div className="toast-stack" aria-live="polite">
      {toasts.map((toast) => {
        const Icon = icons[toast.kind];
        return (
          <div
            key={toast.id}
            className={`toast toast-${toast.kind} ${toast.onClick ? "toast-clickable" : ""}`}
            onClick={() => {
              toast.onClick?.();
              if (toast.onClick) dismiss(toast.id);
            }}
            role={toast.onClick ? "button" : undefined}
            tabIndex={toast.onClick ? 0 : undefined}
            onKeyDown={(event) => {
              if (toast.onClick && (event.key === "Enter" || event.key === " ")) {
                toast.onClick();
                dismiss(toast.id);
              }
            }}
          >
            <div className="toast-icon">
              {toast.avatarUrl ? (
                <img src={mediaUrl(toast.avatarUrl)} alt="" />
              ) : toast.kind === "message" || toast.kind === "call" ? (
                <span className="toast-initial">{initials(toast.title)}</span>
              ) : (
                <Icon size={18} />
              )}
            </div>
            <div className="toast-copy">
              <strong>{toast.title}</strong>
              {toast.description && <span>{toast.description}</span>}
            </div>
            <button
              className="toast-close"
              aria-label="Cerrar notificación"
              onClick={(event) => {
                event.stopPropagation();
                dismiss(toast.id);
              }}
            >
              <X size={14} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
