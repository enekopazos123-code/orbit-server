import { useUiStore } from "../../store/ui";
import { CreateChannelModal } from "./CreateChannelModal";
import { CreateServerModal } from "./CreateServerModal";
import { JoinServerModal } from "./JoinServerModal";
import { Lightbox } from "./Lightbox";
import { NewDmModal } from "./NewDmModal";
import { ProfileModal } from "./ProfileModal";
import { SearchModal } from "./SearchModal";
import { SettingsModal } from "./SettingsModal";

export function ModalHost() {
  const modal = useUiStore((state) => state.modal);
  const closeModal = useUiStore((state) => state.closeModal);

  if (!modal) return null;

  switch (modal.type) {
    case "create-server":
      return <CreateServerModal onClose={closeModal} />;
    case "join-server":
      return <JoinServerModal onClose={closeModal} />;
    case "create-channel":
      return <CreateChannelModal serverId={modal.serverId} onClose={closeModal} />;
    case "new-dm":
      return <NewDmModal onClose={closeModal} />;
    case "profile":
      return <ProfileModal userId={modal.userId} onClose={closeModal} />;
    case "search":
      return <SearchModal onClose={closeModal} />;
    case "settings":
      return <SettingsModal initialTab={modal.tab} onClose={closeModal} />;
    case "lightbox":
      return <Lightbox src={modal.src} name={modal.name} onClose={closeModal} />;
    default:
      return null;
  }
}
