import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cn } from "../../lib/utils";

export function Modal({
  title,
  subtitle,
  children,
  onClose,
  size = "md",
  className,
  bodyClassName,
  hideHeader = false,
  closeOnBackdrop = true,
}: {
  title?: string;
  subtitle?: string;
  children: ReactNode;
  onClose: () => void;
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
  bodyClassName?: string;
  hideHeader?: boolean;
  closeOnBackdrop?: boolean;
}) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previous;
    };
  }, [onClose]);

  return createPortal(
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (closeOnBackdrop && event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className={cn("modal", `modal-${size}`, className)}
        role="dialog"
        aria-modal="true"
        aria-label={title ?? "Diálogo"}
      >
        {!hideHeader && (
          <header className="modal-header">
            <div>
              {title && <h2>{title}</h2>}
              {subtitle && <p>{subtitle}</p>}
            </div>
            <button className="icon-btn modal-close" onClick={onClose} aria-label="Cerrar">
              <X size={19} />
            </button>
          </header>
        )}
        <div className={cn("modal-body", bodyClassName)}>{children}</div>
      </div>
    </div>,
    document.body,
  );
}
