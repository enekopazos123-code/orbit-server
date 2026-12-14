import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { env } from "./env.js";

fs.mkdirSync(env.dataDir, { recursive: true });
fs.mkdirSync(env.uploadDir, { recursive: true });

export const db = new DatabaseSync(path.join(env.dataDir, "orbit.db"));

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = NORMAL;
  PRAGMA foreign_keys = ON;
  PRAGMA busy_timeout = 5000;
`);

const migrations: Array<{ version: number; sql: string }> = [
  {
    version: 1,
    sql: `
      CREATE TABLE users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        username TEXT NOT NULL UNIQUE,
        display_name TEXT NOT NULL,
        password_hash TEXT,
        avatar_url TEXT,
        bio TEXT NOT NULL DEFAULT '',
        custom_status TEXT NOT NULL DEFAULT '',
        preferred_status TEXT NOT NULL DEFAULT 'online'
          CHECK (preferred_status IN ('online', 'idle', 'dnd')),
        is_bot INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        last_seen_at TEXT
      );

      CREATE TABLE servers (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        icon_url TEXT,
        owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        invite_code TEXT NOT NULL UNIQUE,
        is_public INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE server_members (
        server_id TEXT NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        role TEXT NOT NULL DEFAULT 'member'
          CHECK (role IN ('owner', 'admin', 'member')),
        joined_at TEXT NOT NULL,
        PRIMARY KEY (server_id, user_id)
      );

      CREATE TABLE channels (
        id TEXT PRIMARY KEY,
        server_id TEXT NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        type TEXT NOT NULL DEFAULT 'text'
          CHECK (type IN ('text', 'voice')),
        topic TEXT NOT NULL DEFAULT '',
        position INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        UNIQUE (server_id, name, type)
      );

      CREATE TABLE dm_threads (
        id TEXT PRIMARY KEY,
        pair_key TEXT NOT NULL UNIQUE,
        created_at TEXT NOT NULL
      );

      CREATE TABLE dm_members (
        thread_id TEXT NOT NULL REFERENCES dm_threads(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        PRIMARY KEY (thread_id, user_id)
      );

      CREATE TABLE uploads (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        url TEXT NOT NULL,
        name TEXT NOT NULL,
        mime TEXT NOT NULL,
        size INTEGER NOT NULL,
        kind TEXT NOT NULL CHECK (kind IN ('image', 'file')),
        created_at TEXT NOT NULL
      );

      CREATE TABLE messages (
        seq INTEGER PRIMARY KEY AUTOINCREMENT,
        id TEXT NOT NULL UNIQUE,
        conversation_type TEXT NOT NULL CHECK (conversation_type IN ('channel', 'dm')),
        conversation_id TEXT NOT NULL,
        author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        content TEXT NOT NULL DEFAULT '',
        upload_id TEXT REFERENCES uploads(id) ON DELETE SET NULL,
        reply_to_id TEXT REFERENCES messages(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        edited_at TEXT
      );

      CREATE INDEX idx_messages_conversation
        ON messages (conversation_type, conversation_id, seq);
      CREATE INDEX idx_messages_author ON messages (author_id);

      CREATE TABLE reactions (
        message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        emoji TEXT NOT NULL,
        created_at TEXT NOT NULL,
        PRIMARY KEY (message_id, user_id, emoji)
      );

      CREATE TABLE reads (
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        conversation_type TEXT NOT NULL CHECK (conversation_type IN ('channel', 'dm')),
        conversation_id TEXT NOT NULL,
        last_read_seq INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (user_id, conversation_type, conversation_id)
      );
    `,
  },
];

db.exec(`
  CREATE TABLE IF NOT EXISTS _migrations (
    version INTEGER PRIMARY KEY,
    applied_at TEXT NOT NULL
  );
`);

function migrate(): void {
  const row = db
    .prepare("SELECT COALESCE(MAX(version), 0) AS version FROM _migrations")
    .get() as { version: number };

  for (const migration of migrations) {
    if (migration.version <= row.version) continue;
    db.exec("BEGIN");
    try {
      db.exec(migration.sql);
      db.prepare("INSERT INTO _migrations (version, applied_at) VALUES (?, ?)").run(
        migration.version,
        new Date().toISOString(),
      );
      db.exec("COMMIT");
      console.log(`[orbit] Migración ${migration.version} aplicada.`);
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }
}

export const SYSTEM_USER_ID = "usr_orbit_system";
export const COMMUNITY_SERVER_ID = "srv_orbit_community";

function seed(): void {
  const now = new Date().toISOString();

  db.prepare(
    `INSERT OR IGNORE INTO users
      (id, email, username, display_name, password_hash, avatar_url, bio, custom_status,
       preferred_status, is_bot, created_at, last_seen_at)
     VALUES (?, ?, ?, ?, NULL, NULL, ?, ?, 'online', 1, ?, ?)`,
  ).run(
    SYSTEM_USER_ID,
    "system@orbit.local",
    "orbit",
    "Orbit",
    "El asistente de tu comunidad. Aquí empieza todo.",
    "Comunidad oficial",
    now,
    now,
  );

  db.prepare(
    `INSERT OR IGNORE INTO servers
      (id, name, icon_url, owner_id, invite_code, is_public, created_at)
     VALUES (?, ?, NULL, ?, ?, 1, ?)`,
  ).run(COMMUNITY_SERVER_ID, "Orbit Community", SYSTEM_USER_ID, "ORBIT", now);

  db.prepare(
    `INSERT OR IGNORE INTO server_members (server_id, user_id, role, joined_at)
     VALUES (?, ?, 'owner', ?)`,
  ).run(COMMUNITY_SERVER_ID, SYSTEM_USER_ID, now);

  const channels = [
    {
      id: "chn_orbit_general",
      name: "general",
      type: "text",
      topic: "Conversaciones, ideas y buena compañía.",
      position: 0,
    },
    {
      id: "chn_orbit_presentaciones",
      name: "presentaciones",
      type: "text",
      topic: "Preséntate y cuéntanos dónde estás.",
      position: 1,
    },
    {
      id: "chn_orbit_voz",
      name: "voz-general",
      type: "voice",
      topic: "Entra y saluda.",
      position: 2,
    },
  ];

  for (const channel of channels) {
    db.prepare(
      `INSERT OR IGNORE INTO channels
        (id, server_id, name, type, topic, position, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      channel.id,
      COMMUNITY_SERVER_ID,
      channel.name,
      channel.type,
      channel.topic,
      channel.position,
      now,
    );
  }

  const existingWelcome = db
    .prepare(
      `SELECT id FROM messages
       WHERE conversation_type = 'channel' AND conversation_id = ? LIMIT 1`,
    )
    .get("chn_orbit_general");

  if (!existingWelcome) {
    db.prepare(
      `INSERT INTO messages
        (id, conversation_type, conversation_id, author_id, content, created_at)
       VALUES (?, 'channel', ?, ?, ?, ?)`,
    ).run(
      randomUUID(),
      "chn_orbit_general",
      SYSTEM_USER_ID,
      "Bienvenido a **Orbit** 🚀\n\nEsta es la comunidad pública de tu instancia. Preséntate, crea tu propio servidor e invita a tus amigos con el código de invitación.\n\nPuedes hablar por voz o vídeo desde cualquier mensaje directo, o entrar en un canal de voz. Todo lo que envías se queda en *tu* servidor.",
      now,
    );
  }
}

migrate();
seed();

console.log(`[orbit] Base de datos lista en ${path.join(env.dataDir, "orbit.db")}`);
