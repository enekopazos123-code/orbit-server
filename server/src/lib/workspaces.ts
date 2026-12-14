import { db, SYSTEM_USER_ID } from "../db.js";
import { makeId, makeInviteCode } from "./ids.js";
import type { ChannelRow, ServerRow } from "./models.js";

function uniqueInviteCode(): string {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const code = makeInviteCode();
    const exists = db.prepare("SELECT 1 FROM servers WHERE invite_code = ?").get(code);
    if (!exists) return code;
  }
  throw new Error("No se pudo generar un código de invitación único.");
}

export function createDefaultChannels(serverId: string): ChannelRow[] {
  const now = new Date().toISOString();
  const defs: Array<{
    id: string;
    name: string;
    type: "text" | "voice";
    topic: string;
    position: number;
  }> = [
    {
      id: makeId("chn"),
      name: "general",
      type: "text",
      topic: "Todo empieza aquí.",
      position: 0,
    },
    {
      id: makeId("chn"),
      name: "general",
      type: "voice",
      topic: "Entra y habla con tu gente.",
      position: 1,
    },
  ];

  for (const channel of defs) {
    db.prepare(
      `INSERT INTO channels (id, server_id, name, type, topic, position, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      channel.id,
      serverId,
      channel.name,
      channel.type,
      channel.topic,
      channel.position,
      now,
    );
  }

  return defs.map((channel) => ({
    ...channel,
    server_id: serverId,
    created_at: now,
  }));
}

export function createUserWorkspace(
  userId: string,
  displayName: string,
  username: string,
): { server: ServerRow; channels: ChannelRow[] } {
  const serverId = makeId("srv");
  const now = new Date().toISOString();
  const serverName = "Mi espacio";

  db.prepare(
    `INSERT INTO servers (id, name, icon_url, owner_id, invite_code, is_public, created_at)
     VALUES (?, ?, NULL, ?, ?, 0, ?)`,
  ).run(serverId, serverName, userId, uniqueInviteCode(), now);

  db.prepare(
    `INSERT INTO server_members (server_id, user_id, role, joined_at)
     VALUES (?, ?, 'owner', ?)`,
  ).run(serverId, userId, now);

  const channels = createDefaultChannels(serverId);

  db.prepare(
    `INSERT INTO messages
      (id, conversation_type, conversation_id, author_id, content, created_at)
     VALUES (?, 'channel', ?, ?, ?, ?)`,
  ).run(
    makeId("msg"),
    channels[0].id,
    SYSTEM_USER_ID,
    `¡Hola, **${displayName}**! 👋\n\nEste es tu espacio privado, @${username}. Invita a quien quieras con el código **${db
      .prepare("SELECT invite_code FROM servers WHERE id = ?")
      .get(serverId)!.invite_code}**, crea canales y empieza a hablar.\n\nTambién formas parte de **Orbit Community**, donde puedes conocer a más personas de esta instancia.`,
    now,
  );

  return {
    server: {
      id: serverId,
      name: serverName,
      icon_url: null,
      owner_id: userId,
      invite_code: db.prepare("SELECT invite_code FROM servers WHERE id = ?").get(serverId)!
        .invite_code as string,
      is_public: 0,
      created_at: now,
    },
    channels,
  };
}

export function joinCommunity(userId: string): void {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT OR IGNORE INTO server_members (server_id, user_id, role, joined_at)
     VALUES ('srv_orbit_community', ?, 'member', ?)`,
  ).run(userId, now);
}
