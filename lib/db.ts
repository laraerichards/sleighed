import "server-only"
import fs from "node:fs"
import path from "node:path"
import { DatabaseSync } from "node:sqlite"

/*
 * Accounts live in a local SQLite file (data/sleighed.db, gitignored) — never in Stream, because
 * Stream user objects are readable by other users. Stream only gets the public bits: id, name, avatar.
 */
let _db: DatabaseSync | null = null

export function db() {
  if (_db) return _db
  const dir = path.join(process.cwd(), "data")
  fs.mkdirSync(dir, { recursive: true })
  const d = new DatabaseSync(path.join(dir, "sleighed.db"))
  d.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS users (
      id         TEXT PRIMARY KEY,          -- slug of username; also the Stream user id
      username   TEXT NOT NULL,
      pw_hash    TEXT NOT NULL,
      avatar     TEXT NOT NULL DEFAULT 'santa',
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS invites (
      token      TEXT PRIMARY KEY,
      list_id    TEXT NOT NULL,              -- family id
      created_by TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL
    );
    -- A family = one shared gift list. Family names are unique (case-insensitive, by name_key).
    CREATE TABLE IF NOT EXISTS families (
      id         TEXT PRIMARY KEY,           -- also the Stream feed id for its lists
      name       TEXT NOT NULL,
      name_key   TEXT NOT NULL UNIQUE,
      owner_id   TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS memberships (
      family_id  TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
      user_id    TEXT NOT NULL,
      role       TEXT NOT NULL CHECK (role IN ('owner', 'member')),
      joined_at  INTEGER NOT NULL,
      PRIMARY KEY (family_id, user_id)
    );
    -- The look-only demo family (seeded by scripts/seed-family.mjs --sample).
    INSERT OR IGNORE INTO families (id, name, name_key, owner_id, created_at) VALUES
      ('sample', 'Sample Family', 'sample-family', 'sample', 0);
    INSERT OR IGNORE INTO memberships (family_id, user_id, role, joined_at) VALUES
      ('sample', 'sample', 'owner', 0);
    -- Each family's own deal agent: name, personality, and (optionally) their own API key, encrypted.
    CREATE TABLE IF NOT EXISTS family_agents (
      family_id    TEXT PRIMARY KEY REFERENCES families(id) ON DELETE CASCADE,
      name         TEXT NOT NULL DEFAULT 'Jingle',
      personality  TEXT NOT NULL DEFAULT 'cheeky',
      key_enc      TEXT,
      key_last4    TEXT,
      free_month   TEXT,
      free_used    INTEGER NOT NULL DEFAULT 0,
      updated_at   INTEGER NOT NULL
    );
    -- Owner invited an existing user by username; they accept or decline.
    CREATE TABLE IF NOT EXISTS member_invites (
      family_id  TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
      user_id    TEXT NOT NULL,
      invited_by TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (family_id, user_id)
    );
  `)
  // Usernames can change; sign-in looks them up by username_key (unique), while id stays fixed.
  const cols = d.prepare("PRAGMA table_info(users)").all() as unknown as { name: string }[]
  if (!cols.some((c) => c.name === "username_key")) {
    d.exec("ALTER TABLE users ADD COLUMN username_key TEXT")
    d.exec("UPDATE users SET username_key = id WHERE username_key IS NULL")
  }
  d.exec("CREATE UNIQUE INDEX IF NOT EXISTS users_username_key ON users(username_key)")
  // Sign in with email. Emails stay in this database: never sent to Stream, only shown to family owners.
  if (!cols.some((c) => c.name === "email")) d.exec("ALTER TABLE users ADD COLUMN email TEXT")
  d.exec("CREATE UNIQUE INDEX IF NOT EXISTS users_email ON users(email)")
  // Invites by email for people who don't have an account yet; claimed when that email signs up.
  d.exec(`CREATE TABLE IF NOT EXISTS email_invites (
    family_id  TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
    email      TEXT NOT NULL,
    invited_by TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (family_id, email)
  )`)
  // App admins (set with scripts/make-admin.mjs): families they own run on the app's key, no weekly limit.
  if (!cols.some((c) => c.name === "is_admin")) d.exec("ALTER TABLE users ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0")
  // What the free tier has actually cost this month (from the AI provider's reported usage).
  d.exec("CREATE TABLE IF NOT EXISTS platform_spend (month TEXT PRIMARY KEY, usd REAL NOT NULL DEFAULT 0, checks INTEGER NOT NULL DEFAULT 0)")
  const spendCols = (d.prepare("PRAGMA table_info(platform_spend)").all() as unknown as { name: string }[]).map((c) => c.name)
  if (!spendCols.includes("house_usd")) d.exec("ALTER TABLE platform_spend ADD COLUMN house_usd REAL NOT NULL DEFAULT 0")
  // Pluggable agents: which "brain" a family uses, plus its credentials (all secrets encrypted).
  const agentCols = (d.prepare("PRAGMA table_info(family_agents)").all() as unknown as { name: string }[]).map((c) => c.name)
  for (const [col, ddl] of [
    ["provider", "TEXT NOT NULL DEFAULT 'claude'"],
    ["openai_key_enc", "TEXT"],
    ["openai_last4", "TEXT"],
    ["openai_model", "TEXT NOT NULL DEFAULT 'gpt-6.2-astra'"],
    ["webhook_url", "TEXT"],
    ["webhook_secret_enc", "TEXT"],
    ["free_week", "TEXT"],
    ["free_week_used", "INTEGER NOT NULL DEFAULT 0"],
  ] as const) {
    if (!agentCols.includes(col)) d.exec(`ALTER TABLE family_agents ADD COLUMN ${col} ${ddl}`)
  }
  _db = d
  return d
}

export interface FamilyRow {
  id: string
  name: string
  name_key: string
  owner_id: string
  created_at: number
}

export interface UserRow {
  id: string
  username: string
  username_key: string
  pw_hash: string
  avatar: string
  created_at: number
  email: string | null
  is_admin?: number
}
