export interface UserRow {
  id: string;
  email: string;
  username: string;
  display_name: string;
  password_hash: string | null;
  avatar_url: string | null;
  bio: string;
  custom_status: string;
  preferred_status: "online" | "idle" | "dnd";
  is_bot: number;
  created_at: string;
  last_seen_at: string | null;
}

export interface PublicUser {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  bio: string;
  customStatus: string;
  preferredStatus: "online" | "idle" | "dnd";
  isBot: boolean;
  createdAt: string;
  lastSeenAt: string | null;
}

export interface ServerRow {
  id: string;
  name: string;
  icon_url: string | null;
  owner_id: string;
  invite_code: string;
  is_public: number;
  created_at: string;
}

export interface ChannelRow {
  id: string;
  server_id: string;
  name: string;
  type: "text" | "voice";
  topic: string;
  position: number;
  created_at: string;
}

export interface DmThreadRow {
  id: string;
  pair_key: string;
  created_at: string;
}

export interface UploadRow {
  id: string;
  user_id: string;
  url: string;
  name: string;
  mime: string;
  size: number;
  kind: "image" | "file";
  created_at: string;
}

export interface MessageRow {
  seq: number;
  id: string;
  conversation_type: "channel" | "dm";
  conversation_id: string;
  author_id: string;
  content: string;
  upload_id: string | null;
  reply_to_id: string | null;
  created_at: string;
  edited_at: string | null;
}

export interface ReactionRow {
  message_id: string;
  user_id: string;
  emoji: string;
  created_at: string;
}

export function toPublicUser(row: UserRow): PublicUser {
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    avatarUrl: row.avatar_url,
    bio: row.bio,
    customStatus: row.custom_status,
    preferredStatus: row.preferred_status,
    isBot: Boolean(row.is_bot),
    createdAt: row.created_at,
    lastSeenAt: row.last_seen_at,
  };
}

export function toPublicChannel(row: ChannelRow) {
  return {
    id: row.id,
    serverId: row.server_id,
    name: row.name,
    type: row.type,
    topic: row.topic,
    position: row.position,
    createdAt: row.created_at,
  };
}

export function toPublicUpload(row: UploadRow) {
  return {
    id: row.id,
    url: row.url,
    name: row.name,
    mime: row.mime,
    size: row.size,
    kind: row.kind,
  };
}
