import { create } from "zustand";

export type ToastKind = "info" | "success" | "error" | "message" | "call";

export interface Toast {
  id: string;
  title: string;
  description?: string;
  kind: ToastKind;
  avatarUrl?: string | null;
  onClick?: () => void;
}

export type ModalState =
  | { type: "settings"; tab?: "profile" | "appearance" | "account" }
  | { type: "create-server" }
  | { type: "join-server" }
  | { type: "new-dm" }
  | { type: "profile"; userId: string }
  | { type: "search" }
  | { type: "lightbox"; src: string; name: string }
  | { type: "create-channel"; serverId: string }
  | null;

interface UiState {
  modal: ModalState;
  toasts: Toast[];
  openModal: (modal: Exclude<ModalState, null>) => void;
  closeModal: () => void;
  toast: (toast: Omit<Toast, "id"> & { id?: string }) => string;
  dismissToast: (id: string) => void;
}

let toastCounter = 0;

export const useUiStore = create<UiState>((set, get) => ({
  modal: null,
  toasts: [],
  openModal: (modal) => set({ modal }),
  closeModal: () => set({ modal: null }),
  toast: (input) => {
    const id = input.id ?? `toast-${Date.now()}-${toastCounter++}`;
    const toast: Toast = { ...input, id };
    set((state) => ({
      toasts: [...state.toasts.filter((item) => item.id !== id), toast].slice(-4),
    }));
    window.setTimeout(() => {
      get().dismissToast(id);
    }, 5200);
    return id;
  },
  dismissToast: (id) =>
    set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) })),
}));
