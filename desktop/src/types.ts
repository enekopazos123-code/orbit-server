export type PresenceStatus = "online" | "idle" | "dnd" | "offline";
export type PreferredStatus = "online" | "idle" | "dnd";
export type ConversationType = "channel" | "dm";

export interface User {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  bio: string;
  customStatus: string;
  preferredStatus: PreferredStatus;
  isBot: boolean;
  createdAt: string;
  lastSeenAt: string | null;
}

export interface Channel {
  id: string;
  serverId: string;
  name: string;
  type: "text" | "voice";
  topic: string;
  position: number;
  createdAt: string;
}

export interface Server {
  id: string;
  name: string;
  iconUrl: string | null;
  ownerId: string;
  inviteCode: string;
  isPublic: boolean;
  createdAt: string;
  role: "owner" | "admin" | "member";
  memberCount: number;
  channels: Channel[];
  unread: number;
  unreadByChannel: Record<string, number>;
}

export interface Dm {
  id: string;
  createdAt: string;
  otherUser: User;
  lastMessage: Message | null;
  unread: number;
}

export interface Attachment {
  id: string;
  url: string;
  name: string;
  mime: string;
  size: number;
  kind: "image" | "file";
}

export interface Reaction {
  emoji: string;
  users: string[];
}

export interface ReplyPreview {
  id: string;
  content: string;
  author: {
    id: string;
    displayName: string;
    username: string;
  };
}

export interface Message {
  id: string;
  seq: number;
  conversationType: ConversationType;
  conversationId: string;
  content: string;
  createdAt: string;
  editedAt: string | null;
  author: User;
  attachment: Attachment | null;
  reactions: Reaction[];
  replyTo: ReplyPreview | null;
}

export interface ServerMember {
  user: User;
  role: "owner" | "admin" | "member";
  joinedAt: string;
}

export interface VoiceParticipant {
  userId: string;
  user: User;
  state: {
    micEnabled: boolean;
    cameraEnabled: boolean;
    screenSharing: boolean;
  };
}

export interface VoiceActivity {
  serverId: string;
  channelId: string;
  participants: VoiceParticipant[];
}

export interface PublicConfig {
  name: string;
  version: string;
  maxUploadMb: number;
  registrationEnabled: boolean;
}

export interface IceServerConfig {
  urls: string | string[];
  username?: string;
  credential?: string;
}

export interface BootstrapData {
  user: User;
  servers: Server[];
  dms: Dm[];
  online: string[];
  voice: VoiceActivity[];
  config: {
    maxUploadMb: number;
    iceServers: IceServerConfig[];
    version: string;
  };
}

export interface CallConversation {
  type: ConversationType;
  id: string;
  name: string;
  subtitle: string;
  avatarUrl: string | null;
  voiceChannel: boolean;
}

export interface TypingUser {
  userId: string;
  displayName: string;
  expiresAt: number;
}
