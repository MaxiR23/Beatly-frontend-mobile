// packages/core/test/db/migrations.test.ts
//
// Tests for the local database's migrations.
//
// Tested:
// - applies every migration in order on an empty database
// - applies nothing the second time
// - applies only the migrations appended since the last run
// - rolls back a failing migration and does not record it
// - returns a read failure when the database cannot be read
// - numbers the migrations 1..n with no gap
// - creates the AI history tables (migration 2)
// - adds the vote columns to ai_messages (migration 3) and keeps the rows of migration 2
// - adds title, pinned_at and updated_at to ai_conversations (migration 4), backfills updated_at and keeps the rows of migration 3
// - a fresh install and an upgrade from migration 3 end with the same schema
// - never edits a shipped migration (pinned hash per version)
//
// What is covered:
// - the runner against real SQLite (node:sqlite, in memory), the typed outcome, the log entry of a failure
// - Not applicable: expected empty and api failure, the runner calls no API
//
// Run with: pnpm --filter @beatly/core test -- migrations
//
// SEE: packages/core/src/db/migrations.ts

import { createHash } from "node:crypto";

import { describe, expect, it } from "vitest";
import { z } from "zod";

import { MIGRATIONS, migrate } from "../../src/db/migrations.ts";
import { createFakeDb } from "../fakes/db.ts";
import { createFakeLog } from "../fakes/log.ts";

// A new migration appends a line here; an existing line never changes.
const SHIPPED_HASHES: Record<number, string> = {
  1: "4b3522137d6b47ab24e36d258ce09a636e79a43891305915147f4d46f7a72feb",
  2: "ca0c3eecf221310fd5a5612ebc8ab758751d4b57b7879bc80268e559eb9f4958",
  3: "a9a055497e497de2dc2565290f43191c7aa01925c7a9820024f85a80a961b654",
  4: "e04fb7fe4ef1b167e5a9ff5138b841b5972d07754dfa5dfb998cf2ae794a1085",
};

const tables = (db: ReturnType<typeof createFakeDb>) =>
  z
    .array(z.object({ name: z.string() }))
    .parse(
      db.raw.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all(),
    )
    .map((row) => row.name);
const versions = (db: ReturnType<typeof createFakeDb>) =>
  z
    .array(z.object({ version: z.number() }))
    .parse(db.raw.prepare("SELECT version FROM schema_migrations ORDER BY version").all())
    .map((row) => row.version);

describe("migrate", () => {
  it("applies every migration in order on an empty database", async () => {
    const db = createFakeDb();
    const outcome = await migrate(db.port, createFakeLog().port);
    expect(outcome).toEqual({ kind: "success" });
    expect(versions(db)).toEqual(MIGRATIONS.map((m) => m.version));
    expect(tables(db)).toEqual(
      expect.arrayContaining([
        "likes",
        "sync_state",
        "schema_migrations",
        "ai_conversations",
        "ai_messages",
        "ai_playlists",
      ]),
    );
  });

  it("applies nothing the second time", async () => {
    const db = createFakeDb();
    const log = createFakeLog();
    await migrate(db.port, log.port);
    const outcome = await migrate(db.port, log.port);
    expect(outcome).toEqual({ kind: "success" });
    expect(versions(db)).toEqual(MIGRATIONS.map((m) => m.version));
    expect(log.entries).toEqual([]);
  });

  it("applies only the migrations appended since the last run", async () => {
    const db = createFakeDb();
    await migrate(db.port, createFakeLog().port);
    const extra = { version: MIGRATIONS.length + 1, statements: ["CREATE TABLE extra (x TEXT)"] };
    const outcome = await migrate(db.port, createFakeLog().port, [...MIGRATIONS, extra]);
    expect(outcome).toEqual({ kind: "success" });
    expect(versions(db)).toEqual([...MIGRATIONS.map((m) => m.version), MIGRATIONS.length + 1]);
    expect(tables(db)).toContain("extra");
  });

  it("rolls back a failing migration and does not record it", async () => {
    const db = createFakeDb();
    const log = createFakeLog();
    const broken = {
      version: MIGRATIONS.length + 1,
      statements: ["CREATE TABLE half (x TEXT)", "THIS IS NOT SQL"],
    };
    const outcome = await migrate(db.port, log.port, [...MIGRATIONS, broken]);
    expect(outcome).toEqual({ kind: "storage_failure", cause: "write" });
    expect(versions(db)).toEqual(MIGRATIONS.map((m) => m.version));
    expect(tables(db)).not.toContain("half");
    expect(log.entries).toEqual([
      {
        level: "error",
        message: "db.migration_failed",
        fields: { version: MIGRATIONS.length + 1 },
      },
    ]);
  });

  it("returns a read failure when the database cannot be read", async () => {
    const db = createFakeDb();
    db.fail("all");
    const outcome = await migrate(db.port, createFakeLog().port);
    expect(outcome).toEqual({ kind: "storage_failure", cause: "read" });
  });

  it("numbers the migrations 1..n with no gap", () => {
    expect(MIGRATIONS.map((m) => m.version)).toEqual(MIGRATIONS.map((_, index) => index + 1));
  });

  it("adds the vote columns to ai_messages (migration 3) and keeps the rows of migration 2", async () => {
    const db = createFakeDb();
    const log = createFakeLog();
    await migrate(db.port, log.port, MIGRATIONS.slice(0, 2));
    db.raw.exec("INSERT INTO ai_conversations (id, created_at) VALUES (1, 1)");
    db.raw.exec(
      "INSERT INTO ai_messages (conversation_id, seq, role, kind, text) VALUES (1, 0, 'user', 'text', 'hi')",
    );
    expect(await migrate(db.port, log.port)).toEqual({ kind: "success" });
    const columns = z
      .array(z.object({ name: z.string() }))
      .parse(db.raw.prepare("PRAGMA table_info(ai_messages)").all())
      .map((column) => column.name);
    expect(columns).toEqual(expect.arrayContaining(["vote", "vote_reason"]));
    expect(versions(db)).toEqual([1, 2, 3, 4]);
    expect(db.raw.prepare("SELECT text, vote, vote_reason FROM ai_messages").all()).toEqual([
      { text: "hi", vote: null, vote_reason: null },
    ]);
  });

  it("adds title, pinned_at and updated_at to ai_conversations (migration 4), backfills updated_at and keeps the rows of migration 3", async () => {
    const db = createFakeDb();
    const log = createFakeLog();
    await migrate(db.port, log.port, MIGRATIONS.slice(0, 3));
    db.raw.exec("INSERT INTO ai_conversations (id, created_at) VALUES (1, 7)");
    db.raw.exec(
      "INSERT INTO ai_messages (conversation_id, seq, role, kind, text) VALUES (1, 0, 'user', 'text', 'hi')",
    );
    expect(await migrate(db.port, log.port)).toEqual({ kind: "success" });
    expect(versions(db)).toEqual([1, 2, 3, 4]);
    expect(
      db.raw
        .prepare("SELECT id, created_at, title, pinned_at, updated_at FROM ai_conversations")
        .all(),
    ).toEqual([{ id: 1, created_at: 7, title: null, pinned_at: null, updated_at: 7 }]);
    expect(db.raw.prepare("SELECT text FROM ai_messages").all()).toEqual([{ text: "hi" }]);
  });

  it("a fresh install and an upgrade from migration 3 end with the same schema", async () => {
    const fresh = createFakeDb();
    await migrate(fresh.port, createFakeLog().port);
    const upgraded = createFakeDb();
    const log = createFakeLog();
    await migrate(upgraded.port, log.port, MIGRATIONS.slice(0, 3));
    upgraded.raw.exec("INSERT INTO ai_conversations (id, created_at) VALUES (1, 7)");
    await migrate(upgraded.port, log.port);
    const schema = (db: ReturnType<typeof createFakeDb>) =>
      db.raw.prepare("SELECT type, name, sql FROM sqlite_master ORDER BY name").all();
    const columns = (db: ReturnType<typeof createFakeDb>) =>
      db.raw.prepare("PRAGMA table_info(ai_conversations)").all();
    expect(schema(upgraded)).toEqual(schema(fresh));
    expect(columns(upgraded)).toEqual(columns(fresh));
  });

  it("never edits a shipped migration", () => {
    for (const migration of MIGRATIONS) {
      const hash = createHash("sha256").update(JSON.stringify(migration.statements)).digest("hex");
      expect(hash, `migration ${String(migration.version)} changed after shipping`).toBe(
        SHIPPED_HASHES[migration.version],
      );
    }
  });
});
