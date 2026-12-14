import { createPortal } from "react-dom";
import { Download, ExternalLink, X } from "lucide-react";
import { openExternal } from "../../lib/utils";

export function Lightbox({
  src,
  name,
  onClose,
}: {
  src: string;
  name: string;
  onClose: () => void;
}) {
  return createPortal(
    <div
      className="lightbox"
      role="dialog"
      aria-modal="true"
      aria-label={name}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="lightbox-top">
        <span className="lightbox-name">{name}</span>
        <div className="lightbox-actions">
          <button
            className="icon-btn"
            onClick={() => void openExternal(src)}
            aria-label="Abrir en el navegador"
          >
            <ExternalLink size={18} />
          </button>
          <a className="icon-btn" href={src} download={name} aria-label="Descargar imagen">
            <Download size={18} />
          </a>
          <button className="icon-btn" onClick={onClose} aria-label="Cerrar imagen">
            <X size={19} />
          </button>
        </div>
      </div>
      <div className="lightbox-stage">
        <img src={src} alt={name} draggable={false} />
      </div>
    </div>,
    document.body,
  );
}
