// INFO: the local database's migrations: numbered, append-only, applied in order at startup and recorded in schema_migrations; an applied migration is never edited, a change is a new migration.
import { z } from "zod";

import type { DbPort } from "../ports/db.ts";
import type { LogPort } from "../ports/log.ts";
import type { StorageFailure } from "../services/recentSearches.ts";

export interface Migration {
  readonly version: number;
  readonly statements: readonly string[];
}

// likes: artists is the JSON array of {id, name}; liked and pending are 0/1; updated_at is the
// backend's, null for a row only ever changed locally; confirmed_liked is the last state the
// backend accepted (0/1), null when the backend never had the row as far as the mirror knows.
// sync_state: the watermark of a completed sweep, by name.
// AI history (migration 2): ai_messages.role is user or ai; kind is text (user) or answer, playlist, refusal,
// invalid, unanswered, key_rejected; text is the user's message; reply the AI's validated reply as JSON
// (answer, playlist, refusal); for_seq the user message an AI row answers; provider and model those of a
// reply; playlist_id the unsaved id of a playlist reply; resolution JSON {"state":"resolved","found":[...],
// "not_found":n}, {"state":"failed"} or {"state":"rate_limited"}. ai_conversations.provider and model are
// those of its last reply. ai_playlists: the unsaved playlists, cover and songs as JSON, seen_card and
// seen_header 0/1, saved_id the saved playlist's id once saved. Nothing of the key or the account is stored.
// Migration 3: ai_messages.vote is up or down, the user's vote on a playlist row, null until voted; vote_reason the reason of a down vote (one of AI_FEEDBACK_REASONS), null otherwise.
// Migration 4: ai_conversations.title is the user's name for it (1 to 80 characters), null for the default (its first user message); pinned_at when it was pinned, null when it is not; updated_at the time of the last thing the user did in it (start, append, reserve; a late fill does not set it), backfilled from created_at.
export const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    statements: [
      `CREATE TABLE likes (
          track_id TEXT PRIMARY KEY NOT NULL,
          title TEXT NOT NULL,
          artists TEXT NOT NULL,
          album TEXT NOT NULL,
          album_id TEXT NOT NULL,
          thumbnail_url TEXT NOT NULL,
          duration_seconds INTEGER,
          liked INTEGER NOT NULL,
          updated_at TEXT,
          pending INTEGER NOT NULL,
          confirmed_liked INTEGER
        )`,
      `CREATE TABLE sync_state (name TEXT PRIMARY KEY NOT NULL, since TEXT NOT NULL)`,
    ],
  },
  {
    version: 2,
    statements: [
      `CREATE TABLE ai_conversations (
          id INTEGER PRIMARY KEY NOT NULL,
          created_at INTEGER NOT NULL,
          provider TEXT,
          model TEXT
        )`,
      `CREATE TABLE ai_messages (
          conversation_id INTEGER NOT NULL,
          seq INTEGER NOT NULL,
          role TEXT NOT NULL,
          kind TEXT NOT NULL,
          text TEXT,
          reply TEXT,
          for_seq INTEGER,
          provider TEXT,
          model TEXT,
          playlist_id TEXT,
          resolution TEXT,
          PRIMARY KEY (conversation_id, seq)
        )`,
      `CREATE TABLE ai_playlists (
          id TEXT PRIMARY KEY NOT NULL,
          created_at INTEGER NOT NULL,
          title TEXT NOT NULL,
          cover TEXT NOT NULL,
          songs TEXT NOT NULL,
          seen_card INTEGER NOT NULL,
          seen_header INTEGER NOT NULL,
          saved_id TEXT
        )`,
    ],
  },
  {
    version: 3,
    statements: [
      "ALTER TABLE ai_messages ADD COLUMN vote TEXT",
      "ALTER TABLE ai_messages ADD COLUMN vote_reason TEXT",
    ],
  },
  {
    version: 4,
    statements: [
      "ALTER TABLE ai_conversations ADD COLUMN title TEXT",
      "ALTER TABLE ai_conversations ADD COLUMN pinned_at INTEGER",
      "ALTER TABLE ai_conversations ADD COLUMN updated_at INTEGER NOT NULL DEFAULT 0",
      "UPDATE ai_conversations SET updated_at = created_at",
    ],
  },
];

export type MigrateOutcome = { readonly kind: "success" } | StorageFailure;

const appliedSchema = z.object({ version: z.number().int() });

export async function migrate(
  db: DbPort,
  log: LogPort,
  migrations: readonly Migration[] = MIGRATIONS,
): Promise<MigrateOutcome> {
  let rows: unknown[];
  try {
    await db.run(
      "CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY NOT NULL)",
    );
    rows = await db.all("SELECT version FROM schema_migrations");
  } catch {
    log.warn("db.migration_unreadable");
    return { kind: "storage_failure", cause: "read" };
  }
  const parsed = z.array(appliedSchema).safeParse(rows);
  if (!parsed.success) {
    log.warn("db.migration_schema");
    return { kind: "storage_failure", cause: "schema" };
  }
  const applied = new Set(parsed.data.map((row) => row.version));
  for (const migration of migrations) {
    if (applied.has(migration.version)) continue;
    try {
      await db.transaction(async (tx) => {
        for (const statement of migration.statements) await tx.run(statement);
        await tx.run("INSERT INTO schema_migrations (version) VALUES (?)", [migration.version]);
      });
    } catch {
      log.error("db.migration_failed", { version: migration.version });
      return { kind: "storage_failure", cause: "write" };
    }
  }
  return { kind: "success" };
}
