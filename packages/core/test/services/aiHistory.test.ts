// packages/core/test/services/aiHistory.test.ts
//
// Tests for the AI history service, over the node:sqlite fake with the real migrations.
//
// Tested:
// - last: the most recently updated conversation (an older one written after a newer one; a late fill leaves it on the newer one, also while that one is empty) with every kind of message read back identical, with the history sent to the AI; null when nothing was stored; a read, a schema and a migration failure
// - start: a new empty conversation while the previous stays stored; the first one of an empty database; updated_at equal to created_at; a write failure
// - append: the AI and the model of the last reply on the conversation; a null AI with no reply; updated_at set; nothing written on a removed conversation; a write failure
// - removeAnswers and setResolution: only the failed answers of that message; the new resolution; nothing changed when there is no failed answer; a write failure
// - reserve: the question and its answer's place stored together, read back as unanswered with Retry; a retry reserves only the place; a write failure that stores neither row; a place already taken; updated_at set; nothing written on a removed conversation
// - fill: the reserved place replaced by each kind of late answer and read back identical; a later message left untouched; the place left unanswered after a restart; false and nothing written when a retry, clear or an earlier fill took the place; updated_at left as it was while the provider and model are still set, and untouched when the place is gone; a late fill leaves the older conversation where it was in list; false after remove; a write failure
// - setVote: no vote until one is stored; up and each down reason read back; a stored vote never replaced; a message that is not a playlist unchanged; the vote kept when its send to the backend fails; a write failure; two schema failures of the read
// - list: pinned first by pinned_at then by updated_at, the conversations with no message left out, the custom title or the first user message trimmed, kind playlist or question; an empty list; a read, a schema and a migration failure
// - open: one conversation in the shape of last; null for an id that is gone; a read failure
// - rename: the trimmed title, 80 accepted, 81 invalid with nothing changed, blank resets the default, a write failure logged by op and cause only
// - pin and unpin: one and several ids, an already pinned one keeps its place, an empty list writes nothing, a write failure
// - remove: the conversations, their messages and only the unsaved playlists they alone reference, saved ones and others kept, the store forgetting only the deleted ids; an empty list; a failed transaction and a mid-transaction failure deleting nothing; a put queued before not written back, a put after it of an id with no row yet ignored, a put after a failed remove kept, saved and shared ids still put
// - usage: the conversations with messages and the UTF-8 bytes of every text column (the title included); zero for an empty history; a read failure
// - clear: the three tables (votes included, pin and rename too) and the unsaved store emptied, the likes kept; an empty history; a write failure that keeps the rows
// - the AI is sent only the last 10 messages of a longer stored conversation
// - the key never reaches the database or the log
//
// What is covered:
// - with data, expected empty, failure (the db rejecting, a row failing its schema, the migrations failing: the local equivalent of a transport failure)
// - Not applicable: ok:false reasons, because the service calls no API
//
// Run with: pnpm --filter @beatly/core test -- aiHistory
//
// SEE: packages/core/src/services/aiHistory.ts

import { describe, expect, it, vi } from "vitest";

import { migrate, type MigrateOutcome } from "../../src/db/migrations.ts";
import type { AiHistoryEntry } from "../../src/domain/aiHistory.ts";
import type { AiReply } from "../../src/domain/aiReply.ts";
import type { SearchSong } from "../../src/domain/search.ts";
import { createHttpClient } from "../../src/http/client.ts";
import { createAiService } from "../../src/services/ai.ts";
import { createAiChatService, type AiChatMessage } from "../../src/services/aiChat.ts";
import { createAiHistoryService } from "../../src/services/aiHistory.ts";
import { AI_SELECTION_KEY } from "../../src/services/aiKey.ts";
import { createAiUnsavedPlaylists } from "../../src/services/aiUnsavedPlaylists.ts";
import { createFakeAiKeyStore } from "../fakes/aiKeyStore.ts";
import { createFakeAuth } from "../fakes/auth.ts";
import { createFakeDb } from "../fakes/db.ts";
import { createFakeHttp } from "../fakes/http.ts";
import { createFakeLog } from "../fakes/log.ts";
import { createFakeStorage } from "../fakes/storage.ts";

const FAKE_KEY = "sk-ant-FAKE-not-a-real-key-0000";

const song = (id: string): SearchSong => ({
  track_id: id,
  title: `Song ${id}`,
  artists: [{ id: "ar1", name: "Artist ñ" }],
  album: "Album",
  album_id: "a1",
  duration_seconds: 200,
  thumbnail_url: "",
  image: null,
});

const tracks = Array.from({ length: 10 }, (_, i) => ({
  artist: `Artist ${String(i)}`,
  title: `Song ${String(i)}`,
}));
const answer: Extract<AiReply, { type: "answer" }> = { type: "answer", text: "It is a ballad." };
const playlistReply: Extract<AiReply, { type: "playlist" }> = {
  type: "playlist",
  title: "Night drive",
  tracks,
  cover: { family: "noche", hue: 5 },
};
const BY = { provider: "claude", model: "claude-sonnet-5-5" } as const;

async function setup(migrated?: Promise<MigrateOutcome>) {
  const db = createFakeDb();
  const log = createFakeLog();
  const ready = migrated ?? migrate(db.port, log.port);
  await ready;
  let clock = 1000;
  const unsaved = createAiUnsavedPlaylists({ db: db.port, log: log.port, migrated: ready });
  const history = createAiHistoryService({
    db: db.port,
    log: log.port,
    migrated: ready,
    unsaved,
    now: () => clock++,
  });
  return { db, log, unsaved, history };
}

type Setup = Awaited<ReturnType<typeof setup>>;

async function newConversation(history: Setup["history"]): Promise<number> {
  const started = await history.start();
  if (started.kind !== "success") throw new Error("start failed");
  return started.data.id;
}

async function store(
  history: Setup["history"],
  conversation: number,
  entry: AiHistoryEntry,
  forSeq: number | null,
  withBy = false,
) {
  const outcome = await history.append(conversation, entry, forSeq, withBy ? BY : null);
  expect(outcome).toEqual({ kind: "success", data: null });
}

const user = (id: number, text: string): AiHistoryEntry => ({ id, role: "user", text });
const userMsg = (id: number, text: string): Extract<AiHistoryEntry, { role: "user" }> => ({
  id,
  role: "user",
  text,
});
const playlistEntry = (
  id: number,
  playlistId: string,
  prompt: string,
  resolution: Extract<AiHistoryEntry, { kind: "playlist" }>["resolution"],
): Extract<AiHistoryEntry, { kind: "playlist" }> => ({
  id,
  role: "ai",
  kind: "playlist",
  reply: playlistReply,
  playlistId,
  origin: { prompt, provider: "claude", model: "claude-sonnet-5-5" },
  resolution,
  vote: null,
});

describe("last", () => {
  it("stores a conversation with every kind of message and reads it back identical", async () => {
    const { history } = await setup();
    const id = await newConversation(history);
    const entries: AiHistoryEntry[] = [
      user(0, "What is this?"),
      { id: 1, role: "ai", kind: "answer", reply: answer },
      user(2, "A night mix"),
      playlistEntry(3, "ai-1000-3", "A night mix", {
        state: "resolved",
        found: [song("t1"), song("t2")],
        notFound: 8,
      }),
      user(4, "Another"),
      playlistEntry(5, "ai-1000-5", "Another", { state: "resolved", found: [], notFound: 10 }),
      user(6, "Again"),
      playlistEntry(7, "ai-1000-7", "Again", { state: "failed" }),
      user(8, "More"),
      playlistEntry(9, "ai-1000-9", "More", { state: "rate_limited" }),
      user(10, "Cook"),
      { id: 11, role: "ai", kind: "refusal", forId: 10 },
      user(12, "Weird"),
      { id: 13, role: "ai", kind: "invalid", forId: 12 },
      user(14, "Slow"),
      { id: 15, role: "ai", kind: "unanswered", forId: 14 },
      user(16, "Key"),
      { id: 17, role: "ai", kind: "key_rejected", forId: 16 },
    ];
    for (const entry of entries) {
      if (entry.role === "user") await store(history, id, entry, null);
      else {
        const forSeq = "forId" in entry ? entry.forId : entry.id - 1;
        const replied =
          entry.kind === "answer" || entry.kind === "playlist" || entry.kind === "refusal";
        await store(history, id, entry, forSeq, replied);
      }
    }
    const read = await history.last();
    if (read.kind !== "success" || read.data === null) throw new Error("no conversation");
    expect(read.data.entries).toEqual(entries);
    expect(read.data.provider).toBe("claude");
    expect(read.data.model).toBe("claude-sonnet-5-5");
    const expected: AiChatMessage[] = [
      { role: "user", text: "What is this?" },
      { role: "assistant", reply: answer },
      { role: "user", text: "A night mix" },
      { role: "assistant", reply: playlistReply },
      { role: "user", text: "Another" },
      { role: "assistant", reply: playlistReply },
      { role: "user", text: "Again" },
      { role: "assistant", reply: playlistReply },
      { role: "user", text: "More" },
      { role: "assistant", reply: playlistReply },
      { role: "user", text: "Cook" },
      { role: "assistant", reply: { type: "refusal" } },
    ];
    expect(read.data.history).toEqual(expected);
  });

  it("continues the most recently updated conversation by updated_at after a reopen of the service", async () => {
    const { history, db, log, unsaved } = await setup();
    const first = await newConversation(history);
    await store(history, first, user(0, "old"), null);
    const second = await newConversation(history);
    await store(history, second, user(0, "new"), null);
    const reopened = createAiHistoryService({
      db: db.port,
      log: log.port,
      migrated: Promise.resolve({ kind: "success" }),
      unsaved,
    });
    const read = await reopened.last();
    if (read.kind !== "success" || read.data === null) throw new Error("no conversation");
    expect(read.data.id).toBe(second);
    expect(read.data.entries).toEqual([user(0, "new")]);
  });

  it("an older conversation written after a newer one is the one to continue", async () => {
    const { history } = await setup();
    const older = await newConversation(history);
    await newConversation(history);
    await store(history, older, user(0, "again"), null);
    const read = await history.last();
    if (read.kind !== "success" || read.data === null) throw new Error("no conversation");
    expect(read.data.id).toBe(older);
  });

  it("a late fill in an older conversation leaves last on the newer one and the older where it was in list", async () => {
    const { history } = await setup();
    const older = await newConversation(history);
    await history.reserve(older, userMsg(0, "hi"), { seq: 1, forSeq: 0 });
    const newer = await newConversation(history);
    await history.reserve(newer, userMsg(0, "yo"), { seq: 1, forSeq: 0 });
    const before = await history.list();
    expect(
      await history.fill(older, { id: 1, role: "ai", kind: "answer", reply: answer }, 0, BY),
    ).toEqual({ kind: "success", data: true });
    const read = await history.last();
    if (read.kind !== "success" || read.data === null) throw new Error("no conversation");
    expect(read.data.id).toBe(newer);
    const listed = await history.list();
    if (listed.kind !== "success") throw new Error("list failed");
    expect(listed.data.map((c) => c.id)).toEqual([newer, older]);
    expect(listed).toEqual(before);
  });

  it("a late fill leaves last on a newer conversation that is still empty", async () => {
    const { history } = await setup();
    const older = await newConversation(history);
    await history.reserve(older, userMsg(0, "hi"), { seq: 1, forSeq: 0 });
    const newer = await newConversation(history);
    await history.fill(older, { id: 1, role: "ai", kind: "answer", reply: answer }, 0, BY);
    const read = await history.last();
    if (read.kind !== "success" || read.data === null) throw new Error("no conversation");
    expect(read.data.id).toBe(newer);
    expect(read.data.entries).toEqual([]);
  });

  it("reads null when nothing was ever stored", async () => {
    const { history } = await setup();
    expect(await history.last()).toEqual({ kind: "success", data: null });
  });

  it("returns a read failure when the database rejects", async () => {
    const { history, db, log } = await setup();
    db.fail("all");
    expect(await history.last()).toEqual({ kind: "storage_failure", cause: "read" });
    expect(log.entries).toContainEqual({
      level: "warn",
      message: "ai_history.db_failure",
      fields: { op: "read", cause: "read" },
    });
  });

  it("returns a schema failure for a message row that does not match", async () => {
    const { history, db } = await setup();
    const id = await newConversation(history);
    db.raw.exec(
      `INSERT INTO ai_messages (conversation_id, seq, role, kind, for_seq, reply) VALUES (${String(id)}, 0, 'ai', 'answer', 0, 'not json')`,
    );
    expect(await history.last()).toEqual({ kind: "storage_failure", cause: "schema" });
  });

  it("returns a schema failure for an AI of a row that is not one of the three", async () => {
    const { history, db } = await setup();
    const id = await newConversation(history);
    db.raw.exec(
      `INSERT INTO ai_messages (conversation_id, seq, role, kind, text, provider) VALUES (${String(id)}, 0, 'user', 'text', 'hi', 'other')`,
    );
    expect(await history.last()).toEqual({ kind: "storage_failure", cause: "schema" });
  });

  it("returns the migration failure when the migrations failed", async () => {
    const { history } = await setup(Promise.resolve({ kind: "storage_failure", cause: "write" }));
    expect(await history.last()).toEqual({ kind: "storage_failure", cause: "write" });
  });
});

describe("start", () => {
  it("a new conversation reads back empty and the previous one stays stored", async () => {
    const { history, db } = await setup();
    const first = await newConversation(history);
    await store(history, first, user(0, "hello"), null);
    const second = await newConversation(history);
    expect(second).not.toBe(first);
    const read = await history.last();
    if (read.kind !== "success" || read.data === null) throw new Error("no conversation");
    expect(read.data.id).toBe(second);
    expect(read.data.entries).toEqual([]);
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM ai_conversations").get()).toEqual({ n: 2 });
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM ai_messages").get()).toEqual({ n: 1 });
  });

  it("a new conversation's updated_at is its created_at", async () => {
    const { history, db } = await setup();
    const id = await newConversation(history);
    expect(
      db.raw.prepare("SELECT created_at, updated_at FROM ai_conversations WHERE id = ?").get(id),
    ).toEqual({ created_at: 1000, updated_at: 1000 });
  });

  it("starts the first conversation of an empty database", async () => {
    const { history } = await setup();
    const started = await history.start();
    if (started.kind !== "success") throw new Error("start failed");
    expect(started.data.createdAt).toBe(1000);
    expect(started.data.id).toBeGreaterThan(0);
  });

  it("returns a write failure when the transaction rejects", async () => {
    const { history, db } = await setup();
    db.fail("transaction");
    expect(await history.start()).toEqual({ kind: "storage_failure", cause: "write" });
  });
});

describe("append", () => {
  it("stores the AI and the model of the last reply on the conversation", async () => {
    const { history } = await setup();
    const id = await newConversation(history);
    await store(history, id, user(0, "a"), null);
    await store(history, id, { id: 1, role: "ai", kind: "answer", reply: answer }, 0, true);
    await store(history, id, user(2, "b"), null);
    const first = await history.append(
      id,
      { id: 3, role: "ai", kind: "answer", reply: answer },
      2,
      { provider: "openai", model: "gpt-x" },
    );
    expect(first).toEqual({ kind: "success", data: null });
    await store(history, id, user(4, "c"), null);
    await store(history, id, { id: 5, role: "ai", kind: "unanswered", forId: 4 }, 4);
    const read = await history.last();
    if (read.kind !== "success" || read.data === null) throw new Error("no conversation");
    expect(read.data.provider).toBe("openai");
    expect(read.data.model).toBe("gpt-x");
  });

  it("a conversation with no reply keeps a null AI and model", async () => {
    const { history } = await setup();
    const id = await newConversation(history);
    await store(history, id, user(0, "a"), null);
    const read = await history.last();
    if (read.kind !== "success" || read.data === null) throw new Error("no conversation");
    expect(read.data.provider).toBeNull();
    expect(read.data.model).toBeNull();
  });

  it("returns a write failure when the database rejects a write", async () => {
    const { history, db } = await setup();
    const id = await newConversation(history);
    db.fail("transaction");
    expect(await history.append(id, user(0, "a"), null, null)).toEqual({
      kind: "storage_failure",
      cause: "write",
    });
  });
});

const aiRows = (db: Setup["db"], where = "1 = 1") =>
  db.raw.prepare(`SELECT * FROM ai_messages WHERE ${where} ORDER BY seq`).all();

async function entriesOfLast(history: Setup["history"]) {
  const read = await history.last();
  if (read.kind !== "success" || read.data === null) throw new Error("no conversation");
  return read.data;
}

const updatedAtOf = (db: Setup["db"], id: number): unknown =>
  db.raw.prepare("SELECT updated_at FROM ai_conversations WHERE id = ?").get(id);
const messageCount = (db: Setup["db"], id: number): unknown =>
  db.raw.prepare("SELECT COUNT(*) AS n FROM ai_messages WHERE conversation_id = ?").get(id);

describe("append, reserve and fill on updated_at and on a removed conversation", () => {
  it("append sets the conversation's updated_at", async () => {
    const { history, db } = await setup();
    const id = await newConversation(history);
    await store(history, id, user(0, "hi"), null);
    expect(updatedAtOf(db, id)).toEqual({ updated_at: 1001 });
  });

  it("append on a removed conversation writes nothing", async () => {
    const { history, db } = await setup();
    const id = await newConversation(history);
    await store(history, id, user(0, "hi"), null);
    await history.remove([id]);
    expect(await history.append(id, user(1, "late"), null, null)).toEqual({
      kind: "success",
      data: null,
    });
    expect(messageCount(db, id)).toEqual({ n: 0 });
  });

  it("reserve sets the conversation's updated_at", async () => {
    const { history, db } = await setup();
    const id = await newConversation(history);
    await history.reserve(id, userMsg(0, "hi"), { seq: 1, forSeq: 0 });
    expect(updatedAtOf(db, id)).toEqual({ updated_at: 1001 });
  });

  it("reserve on a removed conversation writes nothing", async () => {
    const { history, db } = await setup();
    const id = await newConversation(history);
    await history.reserve(id, userMsg(0, "hi"), { seq: 1, forSeq: 0 });
    await history.remove([id]);
    expect(await history.reserve(id, userMsg(2, "late"), { seq: 3, forSeq: 2 })).toEqual({
      kind: "success",
      data: null,
    });
    expect(messageCount(db, id)).toEqual({ n: 0 });
  });

  it("fill leaves updated_at as it was and still sets the provider and model", async () => {
    const { history, db } = await setup();
    const id = await newConversation(history);
    await history.reserve(id, userMsg(0, "hi"), { seq: 1, forSeq: 0 });
    const reserved = updatedAtOf(db, id);
    await history.fill(id, { id: 1, role: "ai", kind: "answer", reply: answer }, 0, BY);
    expect(reserved).toEqual({ updated_at: 1001 });
    expect(updatedAtOf(db, id)).toEqual({ updated_at: 1001 });
    expect(
      db.raw.prepare("SELECT provider, model FROM ai_conversations WHERE id = ?").get(id),
    ).toEqual({ provider: BY.provider, model: BY.model });
  });

  it("fill with a place that is gone does not touch updated_at", async () => {
    const { history, db } = await setup();
    const id = await newConversation(history);
    await history.reserve(id, userMsg(0, "hi"), { seq: 1, forSeq: 0 });
    await history.removeAnswers(id, 0);
    const before = updatedAtOf(db, id);
    expect(
      await history.fill(id, { id: 1, role: "ai", kind: "answer", reply: answer }, 0, BY),
    ).toEqual({ kind: "success", data: false });
    expect(updatedAtOf(db, id)).toEqual(before);
  });

  it("fill after remove reports false and writes nothing", async () => {
    const { history, db } = await setup();
    const id = await newConversation(history);
    await history.reserve(id, userMsg(0, "hi"), { seq: 1, forSeq: 0 });
    await history.remove([id]);
    expect(
      await history.fill(id, { id: 1, role: "ai", kind: "answer", reply: answer }, 0, BY),
    ).toEqual({ kind: "success", data: false });
    expect(messageCount(db, id)).toEqual({ n: 0 });
  });
});

describe("reserve", () => {
  it("stores the question and reserves its answer's place, read back as unanswered with Retry", async () => {
    const { history } = await setup();
    const id = await newConversation(history);
    expect(await history.reserve(id, userMsg(0, "hi"), { seq: 1, forSeq: 0 })).toEqual({
      kind: "success",
      data: null,
    });
    const read = await entriesOfLast(history);
    expect(read.entries).toEqual([
      { id: 0, role: "user", text: "hi" },
      { id: 1, role: "ai", kind: "unanswered", forId: 0 },
    ]);
    expect(read.history).toEqual([]);
  });

  it("a retry reserves only the answer's place", async () => {
    const { history, db } = await setup();
    const id = await newConversation(history);
    await store(history, id, user(0, "hi"), null);
    expect(await history.reserve(id, null, { seq: 1, forSeq: 0 })).toEqual({
      kind: "success",
      data: null,
    });
    expect(aiRows(db)).toHaveLength(2);
    expect((await entriesOfLast(history)).entries[1]).toEqual({
      id: 1,
      role: "ai",
      kind: "unanswered",
      forId: 0,
    });
  });

  it("returns a write failure and stores neither row when the transaction rejects", async () => {
    const { history, db } = await setup();
    const id = await newConversation(history);
    db.fail("transaction");
    expect(await history.reserve(id, userMsg(0, "hi"), { seq: 1, forSeq: 0 })).toEqual({
      kind: "storage_failure",
      cause: "write",
    });
    expect(aiRows(db)).toHaveLength(0);
  });

  it("returns a write failure when the place is already taken", async () => {
    const { history, db } = await setup();
    const id = await newConversation(history);
    await history.reserve(id, userMsg(0, "hi"), { seq: 1, forSeq: 0 });
    const before = aiRows(db);
    expect(await history.reserve(id, userMsg(2, "again"), { seq: 1, forSeq: 2 })).toEqual({
      kind: "storage_failure",
      cause: "write",
    });
    expect(aiRows(db)).toEqual(before);
  });
});

const lateAnswers: [string, Exclude<AiHistoryEntry, { role: "user" }>][] = [
  ["answer", { id: 1, role: "ai", kind: "answer", reply: answer }],
  [
    "playlist resolved",
    playlistEntry(1, "ai-1000-1", "hi", {
      state: "resolved",
      found: [song("t1")],
      notFound: 9,
    }),
  ],
  ["playlist failed", playlistEntry(1, "ai-1000-1", "hi", { state: "failed" })],
  ["playlist rate limited", playlistEntry(1, "ai-1000-1", "hi", { state: "rate_limited" })],
  ["refusal", { id: 1, role: "ai", kind: "refusal", forId: 0 }],
  ["invalid", { id: 1, role: "ai", kind: "invalid", forId: 0 }],
  ["key_rejected", { id: 1, role: "ai", kind: "key_rejected", forId: 0 }],
  ["unanswered", { id: 1, role: "ai", kind: "unanswered", forId: 0 }],
];

describe("fill", () => {
  async function reserved() {
    const ctx = await setup();
    const id = await newConversation(ctx.history);
    await ctx.history.reserve(id, userMsg(0, "hi"), { seq: 1, forSeq: 0 });
    return { ...ctx, id };
  }

  it.each(lateAnswers)(
    "fills the reserved place with %s and reads it back identical",
    async (_name, entry) => {
      const { history, id } = await reserved();
      const hasReply = "reply" in entry || entry.kind === "refusal";
      expect(await history.fill(id, entry, 0, hasReply ? BY : null)).toEqual({
        kind: "success",
        data: true,
      });
      const read = await entriesOfLast(history);
      expect(read.entries).toEqual([{ id: 0, role: "user", text: "hi" }, entry]);
      expect(read.history.length).toBe(hasReply ? 2 : 0);
      if (hasReply) {
        expect(read.provider).toBe(BY.provider);
        expect(read.model).toBe(BY.model);
      }
    },
  );

  it("an answer that lands after the next message was sent fills its own place and leaves the next message untouched", async () => {
    const { history, db, id } = await reserved();
    await history.reserve(id, userMsg(2, "next"), { seq: 3, forSeq: 2 });
    const before = aiRows(db, "seq IN (2, 3)");
    expect(
      await history.fill(id, { id: 1, role: "ai", kind: "answer", reply: answer }, 0, BY),
    ).toEqual({ kind: "success", data: true });
    expect((await entriesOfLast(history)).entries).toEqual([
      { id: 0, role: "user", text: "hi" },
      { id: 1, role: "ai", kind: "answer", reply: answer },
      { id: 2, role: "user", text: "next" },
      { id: 3, role: "ai", kind: "unanswered", forId: 2 },
    ]);
    expect(aiRows(db, "seq IN (2, 3)")).toEqual(before);
  });

  it("a later opening continues after the reserved place", async () => {
    const { history, db, log, unsaved } = await reserved();
    const reopened = createAiHistoryService({
      db: db.port,
      log: log.port,
      migrated: Promise.resolve({ kind: "success" }),
      unsaved,
    });
    const read = await entriesOfLast(reopened);
    expect(Math.max(...read.entries.map((entry) => entry.id))).toBe(1);
    expect(history).toBeDefined();
  });

  it("the app closed in the middle: the reserved place stays unanswered after a restart", async () => {
    const { db, log } = await reserved();
    const unsaved = createAiUnsavedPlaylists({
      db: db.port,
      log: log.port,
      migrated: Promise.resolve({ kind: "success" }),
    });
    const restarted = createAiHistoryService({
      db: db.port,
      log: log.port,
      migrated: Promise.resolve({ kind: "success" }),
      unsaved,
    });
    const read = await entriesOfLast(restarted);
    expect(read.entries).toEqual([
      { id: 0, role: "user", text: "hi" },
      { id: 1, role: "ai", kind: "unanswered", forId: 0 },
    ]);
    expect(read.history).toEqual([]);
  });

  it("a place removed by a retry is not filled: false and nothing written", async () => {
    const { history, db, id } = await reserved();
    await history.removeAnswers(id, 0);
    expect(
      await history.fill(id, { id: 1, role: "ai", kind: "answer", reply: answer }, 0, BY),
    ).toEqual({ kind: "success", data: false });
    expect(aiRows(db, "role = 'ai'")).toHaveLength(0);
  });

  it("a place deleted by clear is not filled: false and no row comes back", async () => {
    const { history, db, id } = await reserved();
    await history.clear();
    expect(
      await history.fill(id, { id: 1, role: "ai", kind: "answer", reply: answer }, 0, BY),
    ).toEqual({ kind: "success", data: false });
    for (const table of ["ai_conversations", "ai_messages", "ai_playlists"]) {
      expect(db.raw.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()).toEqual({ n: 0 });
    }
  });

  it("a place already filled is not filled again", async () => {
    const { history, id } = await reserved();
    const first = { id: 1, role: "ai", kind: "answer", reply: answer } as const;
    await history.fill(id, first, 0, BY);
    expect(
      await history.fill(
        id,
        { id: 1, role: "ai", kind: "answer", reply: { type: "answer", text: "Other" } },
        0,
        BY,
      ),
    ).toEqual({ kind: "success", data: false });
    expect((await entriesOfLast(history)).entries[1]).toEqual(first);
  });

  it("returns a write failure when the database rejects", async () => {
    const { history, db, id } = await reserved();
    db.fail("transaction");
    expect(
      await history.fill(id, { id: 1, role: "ai", kind: "answer", reply: answer }, 0, BY),
    ).toEqual({ kind: "storage_failure", cause: "write" });
  });
});

describe("setVote", () => {
  async function withPlaylist() {
    const ctx = await setup();
    const id = await newConversation(ctx.history);
    await store(ctx.history, id, user(0, "hi"), null);
    await store(ctx.history, id, playlistEntry(1, "ai-1000-1", "hi", { state: "failed" }), 0);
    return { ...ctx, id };
  }
  const playlistOf = async (history: Setup["history"]) => (await entriesOfLast(history)).entries[1];

  it("a playlist message reads back with no vote until one is stored", async () => {
    const { history } = await withPlaylist();
    expect(await playlistOf(history)).toMatchObject({ kind: "playlist", vote: null });
  });

  it.each([
    [{ vote: "up" }],
    [{ vote: "down", reason: "not_what_i_asked" }],
    [{ vote: "down", reason: "missing_songs" }],
    [{ vote: "down", reason: "wrong_songs" }],
    [{ vote: "down", reason: "other" }],
  ] as const)("stores %j on the playlist message and reads it back", async (vote) => {
    const { history, id } = await withPlaylist();
    expect(await history.setVote(id, 1, vote)).toEqual({ kind: "success", data: null });
    expect(await playlistOf(history)).toMatchObject({ kind: "playlist", vote });
  });

  it("a stored vote is never replaced by a second one", async () => {
    const { history, id } = await withPlaylist();
    await history.setVote(id, 1, { vote: "up" });
    await history.setVote(id, 1, { vote: "down", reason: "other" });
    expect(await playlistOf(history)).toMatchObject({ vote: { vote: "up" } });
  });

  it("a vote on a message that is not a playlist changes nothing", async () => {
    const { history, db, id } = await withPlaylist();
    await store(history, id, { id: 2, role: "ai", kind: "answer", reply: answer }, 0);
    expect(await history.setVote(id, 2, { vote: "up" })).toEqual({ kind: "success", data: null });
    expect(
      db.raw.prepare("SELECT COUNT(*) AS n FROM ai_messages WHERE vote IS NOT NULL").get(),
    ).toEqual({ n: 0 });
    expect((await history.last()).kind).toBe("success");
  });

  it.each([
    ["a transport failure", () => Promise.reject(new Error("offline"))],
    ["rate_limited", () => ({ status: 429, body: { ok: false, reason: "rate_limited" } })],
  ])(
    "the vote stays stored when sending it to the backend fails with %s",
    async (_name, handler) => {
      const { history, id } = await withPlaylist();
      await history.setVote(id, 1, { vote: "up" });
      const http = createFakeHttp({ "POST /ai/feedback": handler }, "test://api");
      const client = createHttpClient({
        http: http.port,
        auth: createFakeAuth().port,
        log: createFakeLog().port,
        baseUrl: "test://api",
      });
      const service = createAiService({ client, log: createFakeLog().port });
      const outcome = await service.sendFeedback({
        kind: "playlist",
        vote: "up",
        provider: "claude",
        model: "claude-sonnet-5-5",
      });
      expect(outcome.kind).not.toBe("success");
      expect(http.requests).toHaveLength(1);
      expect(await playlistOf(history)).toMatchObject({ vote: { vote: "up" } });
    },
  );

  it("returns a write failure when the database rejects", async () => {
    const { history, db, id } = await withPlaylist();
    db.fail("run");
    expect(await history.setVote(id, 1, { vote: "up" })).toEqual({
      kind: "storage_failure",
      cause: "write",
    });
  });

  it("a stored down vote with no reason fails the read with the cause schema", async () => {
    const { history, db } = await withPlaylist();
    db.raw.exec("UPDATE ai_messages SET vote = 'down' WHERE kind = 'playlist'");
    expect(await history.last()).toEqual({ kind: "storage_failure", cause: "schema" });
  });

  it("a vote value that is not up or down fails the read with the cause schema", async () => {
    const { history, db } = await withPlaylist();
    db.raw.exec("UPDATE ai_messages SET vote = 'sideways' WHERE kind = 'playlist'");
    expect(await history.last()).toEqual({ kind: "storage_failure", cause: "schema" });
  });
});

describe("removeAnswers and setResolution", () => {
  it("removeAnswers deletes only the failed answers of that user message", async () => {
    const { history } = await setup();
    const id = await newConversation(history);
    await store(history, id, user(0, "a"), null);
    await store(history, id, { id: 1, role: "ai", kind: "unanswered", forId: 0 }, 0);
    await store(history, id, user(2, "b"), null);
    await store(history, id, { id: 3, role: "ai", kind: "invalid", forId: 2 }, 2);
    expect(await history.removeAnswers(id, 0)).toEqual({ kind: "success", data: null });
    const read = await history.last();
    if (read.kind !== "success" || read.data === null) throw new Error("no conversation");
    expect(read.data.entries.map((entry) => entry.id)).toEqual([0, 2, 3]);
  });

  it("removeAnswers of a message with no failed answer changes nothing", async () => {
    const { history } = await setup();
    const id = await newConversation(history);
    await store(history, id, user(0, "a"), null);
    await store(history, id, { id: 1, role: "ai", kind: "answer", reply: answer }, 0, true);
    expect(await history.removeAnswers(id, 0)).toEqual({ kind: "success", data: null });
    const read = await history.last();
    if (read.kind !== "success" || read.data === null) throw new Error("no conversation");
    expect(read.data.entries).toHaveLength(2);
  });

  it("setResolution replaces a playlist's failed resolution with the resolved one", async () => {
    const { history } = await setup();
    const id = await newConversation(history);
    await store(history, id, user(0, "mix"), null);
    await store(history, id, playlistEntry(1, "ai-1-1", "mix", { state: "failed" }), 0, true);
    const resolved = { state: "resolved", found: [song("t1")], notFound: 9 } as const;
    expect(await history.setResolution(id, 1, resolved)).toEqual({ kind: "success", data: null });
    const read = await history.last();
    if (read.kind !== "success" || read.data === null) throw new Error("no conversation");
    expect(read.data.entries[1]).toMatchObject({ kind: "playlist", resolution: resolved });
  });

  it("removeAnswers returns a write failure when the database rejects", async () => {
    const { history, db } = await setup();
    db.fail("run");
    expect(await history.removeAnswers(1, 0)).toEqual({ kind: "storage_failure", cause: "write" });
  });

  it("setResolution returns a write failure when the database rejects", async () => {
    const { history, db } = await setup();
    db.fail("run");
    expect(await history.setResolution(1, 1, { state: "failed" })).toEqual({
      kind: "storage_failure",
      cause: "write",
    });
  });
});

function storedBytes(db: Setup["db"]): number {
  let bytes = 0;
  for (const table of ["ai_conversations", "ai_messages", "ai_playlists"]) {
    for (const row of db.raw.prepare(`SELECT * FROM ${table}`).all()) {
      for (const value of Object.values(row)) {
        if (typeof value === "string") bytes += Buffer.byteLength(value, "utf8");
      }
    }
  }
  return bytes;
}

describe("usage", () => {
  it("counts the conversations with messages and the bytes of their text", async () => {
    const { history, db, unsaved } = await setup();
    const id = await newConversation(history);
    await store(history, id, user(0, "Hola ñandú"), null);
    await store(history, id, { id: 1, role: "ai", kind: "answer", reply: answer }, 0, true);
    await store(history, id, playlistEntry(3, "ai-1-3", "x", { state: "failed" }), 0, true);
    unsaved.put({
      id: "ai-1-3",
      title: "Night drive",
      cover: { family: "noche", hue: 5 },
      songs: [song("t1")],
    });
    unsaved.markSaved("ai-1-3", "p-1");
    await unsaved.idle();
    const outcome = await history.usage();
    expect(outcome).toEqual({
      kind: "success",
      data: { conversations: 1, bytes: storedBytes(db) },
    });
    expect(storedBytes(db)).toBeGreaterThan(0);
  });

  it("counts the bytes of a custom title", async () => {
    const { history, db } = await setup();
    const id = await newConversation(history);
    await store(history, id, user(0, "q"), null);
    const before = await history.usage();
    await history.rename(id, "Ñandú");
    const after = await history.usage();
    if (before.kind !== "success" || after.kind !== "success") throw new Error("usage failed");
    expect(after.data.bytes - before.data.bytes).toBe(Buffer.byteLength("Ñandú", "utf8"));
    expect(after.data.bytes).toBe(storedBytes(db));
  });

  it("counts the bytes of a stored vote", async () => {
    const { history, db } = await setup();
    const id = await newConversation(history);
    await store(history, id, playlistEntry(1, "ai-1-1", "x", { state: "failed" }), 0, true);
    const before = await history.usage();
    await history.setVote(id, 1, { vote: "down", reason: "missing_songs" });
    const after = await history.usage();
    if (before.kind !== "success" || after.kind !== "success") throw new Error("usage failed");
    expect(after.data.bytes - before.data.bytes).toBe("down".length + "missing_songs".length);
    expect(after.data.bytes).toBe(storedBytes(db));
  });

  it("counts a multibyte character by its bytes", async () => {
    const { history } = await setup();
    const id = await newConversation(history);
    await store(history, id, user(0, "ñ"), null);
    const one = await history.usage();
    const id2 = await newConversation(history);
    await store(history, id2, user(0, "n"), null);
    const both = await history.usage();
    if (one.kind !== "success" || both.kind !== "success") throw new Error("usage failed");
    // The second conversation's text is one byte shorter than the first's ñ (two bytes), the rest is the same.
    expect(both.data.bytes - one.data.bytes).toBe(
      Buffer.byteLength("user", "utf8") + Buffer.byteLength("text", "utf8") + 1,
    );
    expect(Buffer.byteLength("ñ", "utf8")).toBe(2);
  });

  it("an empty history is zero conversations and zero bytes", async () => {
    const { history } = await setup();
    expect(await history.usage()).toEqual({
      kind: "success",
      data: { conversations: 0, bytes: 0 },
    });
  });

  it("an empty conversation is not counted", async () => {
    const { history } = await setup();
    await newConversation(history);
    const outcome = await history.usage();
    expect(outcome).toMatchObject({ kind: "success", data: { conversations: 0 } });
  });

  it("returns a read failure when the database rejects", async () => {
    const { history, db } = await setup();
    db.fail("all");
    expect(await history.usage()).toEqual({ kind: "storage_failure", cause: "read" });
  });
});

describe("clear", () => {
  it("deletes conversations, messages and unsaved playlists", async () => {
    const { history, db, unsaved } = await setup();
    const id = await newConversation(history);
    await store(history, id, user(0, "hi"), null);
    unsaved.put({
      id: "ai-1-1",
      title: "Night drive",
      cover: { family: "noche", hue: 5 },
      songs: [song("t1")],
    });
    unsaved.markSaved("ai-1-1", "p-1");
    unsaved.put({
      id: "ai-1-2",
      title: "Other",
      cover: { family: "noche", hue: 5 },
      songs: [song("t1")],
    });
    await unsaved.idle();
    expect(await history.clear()).toEqual({ kind: "success", data: null });
    for (const table of ["ai_conversations", "ai_messages", "ai_playlists"]) {
      expect(db.raw.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()).toEqual({ n: 0 });
    }
    expect(unsaved.get("ai-1-2")).toBeNull();
    expect(unsaved.savedIdOf("ai-1-1")).toBeNull();
    expect(await history.last()).toEqual({ kind: "success", data: null });
  });

  it("after a pin and a rename leaves the list empty", async () => {
    const { history } = await setup();
    const id = await newConversation(history);
    await store(history, id, user(0, "q"), null);
    await history.pin([id]);
    await history.rename(id, "Named");
    await history.clear();
    expect(await history.list()).toEqual({ kind: "success", data: [] });
  });

  it("deletes the stored votes", async () => {
    const { history, db } = await setup();
    const id = await newConversation(history);
    await store(history, id, playlistEntry(1, "ai-1-1", "x", { state: "failed" }), 0, true);
    await history.setVote(id, 1, { vote: "up" });
    await history.clear();
    expect(
      db.raw.prepare("SELECT COUNT(*) AS n FROM ai_messages WHERE vote IS NOT NULL").get(),
    ).toEqual({ n: 0 });
    expect(await history.last()).toEqual({ kind: "success", data: null });
  });

  it("signing out's clear leaves no AI row and keeps the likes", async () => {
    const { history, db } = await setup();
    db.raw.exec(
      "INSERT INTO likes (track_id, title, artists, album, album_id, thumbnail_url, liked, pending) VALUES ('t1', 'T', '[]', 'A', 'a1', '', 1, 0)",
    );
    const id = await newConversation(history);
    await store(history, id, user(0, "hi"), null);
    await store(history, id, playlistEntry(1, "ai-1-1", "x", { state: "failed" }), 0, true);
    await history.setVote(id, 1, { vote: "up" });
    await history.clear();
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM likes").get()).toEqual({ n: 1 });
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM ai_messages").get()).toEqual({ n: 0 });
  });

  it("clearing an empty history succeeds", async () => {
    const { history } = await setup();
    expect(await history.clear()).toEqual({ kind: "success", data: null });
  });

  it("returns a write failure and keeps the rows when the transaction rejects", async () => {
    const { history, db } = await setup();
    const id = await newConversation(history);
    await store(history, id, user(0, "hi"), null);
    db.fail("transaction");
    expect(await history.clear()).toEqual({ kind: "storage_failure", cause: "write" });
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM ai_messages").get()).toEqual({ n: 1 });
  });

  it("keeps the unsaved store's memory when the transaction rejects", async () => {
    const { history, db, unsaved } = await setup();
    unsaved.put({
      id: "ai-1-1",
      title: "Night drive",
      cover: { family: "noche", hue: 5 },
      songs: [song("t1")],
    });
    unsaved.markSaved("ai-1-1", "p-1");
    unsaved.put({
      id: "ai-1-2",
      title: "Other",
      cover: { family: "noche", hue: 5 },
      songs: [song("t1")],
    });
    await unsaved.idle();
    db.fail("transaction");
    expect(await history.clear()).toEqual({ kind: "storage_failure", cause: "write" });
    expect(unsaved.savedIdOf("ai-1-1")).toBe("p-1");
    expect(unsaved.get("ai-1-2")?.title).toBe("Other");
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM ai_playlists").get()).toEqual({ n: 2 });
  });
});

function chatOver(replyJson: unknown, log = createFakeLog()) {
  const aiHost = createFakeHttp(
    {
      "POST /v1/messages": () => ({
        body: {
          content: [{ type: "text", text: JSON.stringify(replyJson) }],
          stop_reason: "end_turn",
        },
      }),
    },
    "https://api.anthropic.com",
  );
  const chat = createAiChatService({
    http: aiHost.port,
    store: createFakeAiKeyStore(JSON.stringify({ v: 1, provider: "claude", key: FAKE_KEY })).port,
    storage: createFakeStorage({
      [AI_SELECTION_KEY]: JSON.stringify({
        provider: "claude",
        model: { id: "claude-sonnet-5-5", name: "claude-sonnet-5-5" },
        recommendedId: "claude-sonnet-5-5",
      }),
    }).port,
    log: log.port,
  });
  return { aiHost, chat, log };
}

const unsavedPlaylist = (id: string) => ({
  id,
  title: `Title ${id}`,
  cover: { family: "noche", hue: 5 } as const,
  songs: [song("t1")],
});

const listOf = async (history: Setup["history"]) => {
  const outcome = await history.list();
  if (outcome.kind !== "success") throw new Error("list failed");
  return outcome.data;
};

const count = (db: Setup["db"], table: string): unknown =>
  db.raw.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get();

describe("list", () => {
  it("pinned first by pinned_at desc, then the rest by updated_at desc", async () => {
    const { history } = await setup();
    const a = await newConversation(history);
    await store(history, a, user(0, "a"), null);
    const b = await newConversation(history);
    await store(history, b, user(0, "b"), null);
    const c = await newConversation(history);
    await store(history, c, user(0, "c"), null);
    const d = await newConversation(history);
    await store(history, d, user(0, "d"), null);
    await history.pin([a]);
    await history.pin([b]);
    await store(history, c, user(1, "c2"), null);
    const items = await listOf(history);
    expect(items.map((i) => [i.id, i.pinned])).toEqual([
      [b, true],
      [a, true],
      [c, false],
      [d, false],
    ]);
  });

  it("leaves out a conversation with no message", async () => {
    const { history } = await setup();
    await newConversation(history);
    const b = await newConversation(history);
    await store(history, b, user(0, "b"), null);
    expect((await listOf(history)).map((i) => i.id)).toEqual([b]);
  });

  it("the title is the custom one, else the first user message trimmed", async () => {
    const { history } = await setup();
    const a = await newConversation(history);
    await store(history, a, user(0, "  first question  "), null);
    await store(history, a, user(2, "second"), null);
    const b = await newConversation(history);
    await store(history, b, user(0, "other"), null);
    await history.rename(b, "My name");
    const items = await listOf(history);
    expect(items.find((i) => i.id === a)?.title).toBe("first question");
    expect(items.find((i) => i.id === b)?.title).toBe("My name");
  });

  it("kind is playlist when a message is a playlist reply, else question", async () => {
    const { history } = await setup();
    const a = await newConversation(history);
    await store(history, a, user(0, "q"), null);
    await store(history, a, { id: 1, role: "ai", kind: "answer", reply: answer }, 0, true);
    const b = await newConversation(history);
    await store(history, b, user(0, "mix"), null);
    await store(history, b, playlistEntry(1, "ai-1-1", "mix", { state: "failed" }), 0, true);
    const items = await listOf(history);
    expect(items.find((i) => i.id === a)?.kind).toBe("question");
    expect(items.find((i) => i.id === b)?.kind).toBe("playlist");
    expect(items.find((i) => i.id === b)?.createdAt).toBeLessThan(
      items.find((i) => i.id === b)?.updatedAt ?? 0,
    );
  });

  it("no conversations is an empty list", async () => {
    const { history } = await setup();
    expect(await history.list()).toEqual({ kind: "success", data: [] });
  });

  it("returns a read failure when the database rejects", async () => {
    const { history, db, log } = await setup();
    db.fail("all");
    expect(await history.list()).toEqual({ kind: "storage_failure", cause: "read" });
    expect(log.entries).toContainEqual({
      level: "warn",
      message: "ai_history.db_failure",
      fields: { op: "read", cause: "read" },
    });
  });

  it("returns a schema failure for a listed conversation with no user message", async () => {
    const { history, db } = await setup();
    const id = await newConversation(history);
    db.raw.exec(
      `INSERT INTO ai_messages (conversation_id, seq, role, kind, for_seq) VALUES (${String(id)}, 1, 'ai', 'unanswered', 0)`,
    );
    expect(await history.list()).toEqual({ kind: "storage_failure", cause: "schema" });
  });

  it("returns the migration failure when the migrations failed", async () => {
    const { history } = await setup(Promise.resolve({ kind: "storage_failure", cause: "write" }));
    expect(await history.list()).toEqual({ kind: "storage_failure", cause: "write" });
  });
});

describe("open", () => {
  it("reads one conversation in the shape of last()", async () => {
    const { history } = await setup();
    const a = await newConversation(history);
    await store(history, a, user(0, "old"), null);
    await store(history, a, { id: 1, role: "ai", kind: "answer", reply: answer }, 0, true);
    const lastWhenNewest = await history.last();
    await newConversation(history).then((b) => store(history, b, user(0, "new"), null));
    const opened = await history.open(a);
    expect(opened).toEqual(lastWhenNewest);
    if (opened.kind !== "success" || opened.data === null) throw new Error("no conversation");
    expect(opened.data.entries.length).toBe(2);
    expect(opened.data.history.length).toBe(2);
  });

  it("is null for an id that is gone", async () => {
    const { history } = await setup();
    expect(await history.open(99)).toEqual({ kind: "success", data: null });
    const a = await newConversation(history);
    await store(history, a, user(0, "x"), null);
    await history.remove([a]);
    expect(await history.open(a)).toEqual({ kind: "success", data: null });
  });

  it("returns a read failure when the database rejects", async () => {
    const { history, db } = await setup();
    db.fail("all");
    expect(await history.open(1)).toEqual({ kind: "storage_failure", cause: "read" });
  });
});

describe("rename", () => {
  it("stores the trimmed title and list reads it", async () => {
    const { history } = await setup();
    const id = await newConversation(history);
    await store(history, id, user(0, "q"), null);
    expect(await history.rename(id, "  Road trip  ")).toEqual({ kind: "success", data: null });
    expect((await listOf(history))[0]?.title).toBe("Road trip");
  });

  it("accepts 80 characters", async () => {
    const { history } = await setup();
    const id = await newConversation(history);
    await store(history, id, user(0, "q"), null);
    expect(await history.rename(id, "a".repeat(80))).toEqual({ kind: "success", data: null });
    expect((await listOf(history))[0]?.title).toBe("a".repeat(80));
  });

  it("81 characters is invalid and nothing changes", async () => {
    const { history, log } = await setup();
    const id = await newConversation(history);
    await store(history, id, user(0, "q"), null);
    expect(await history.rename(id, "a".repeat(81))).toEqual({ kind: "invalid" });
    expect((await listOf(history))[0]?.title).toBe("q");
    expect(log.entries).toEqual([]);
  });

  it("an empty or blank title resets to the first user message", async () => {
    const { history } = await setup();
    const id = await newConversation(history);
    await store(history, id, user(0, "q"), null);
    await history.rename(id, "Named");
    expect(await history.rename(id, "   ")).toEqual({ kind: "success", data: null });
    expect((await listOf(history))[0]?.title).toBe("q");
  });

  it("an unknown id succeeds and writes nothing", async () => {
    const { history, db } = await setup();
    expect(await history.rename(42, "x")).toEqual({ kind: "success", data: null });
    expect(count(db, "ai_conversations")).toEqual({ n: 0 });
  });

  it("returns a write failure logged by op and cause only, never the title", async () => {
    const { history, db, log } = await setup();
    db.fail("run");
    expect(await history.rename(1, "Secret title")).toEqual({
      kind: "storage_failure",
      cause: "write",
    });
    expect(log.entries).toEqual([
      { level: "warn", message: "ai_history.db_failure", fields: { op: "write", cause: "write" } },
    ]);
    expect(JSON.stringify(log.entries)).not.toContain("Secret");
  });
});

describe("pin and unpin", () => {
  const pinnedOf = (db: Setup["db"]): unknown[] =>
    db.raw.prepare("SELECT id, pinned_at FROM ai_conversations ORDER BY id").all();

  it("pins and unpins one id", async () => {
    const { history, db } = await setup();
    const id = await newConversation(history);
    await store(history, id, user(0, "q"), null);
    expect(await history.pin([id])).toEqual({ kind: "success", data: null });
    expect((await listOf(history))[0]?.pinned).toBe(true);
    expect(await history.unpin([id])).toEqual({ kind: "success", data: null });
    expect((await listOf(history))[0]?.pinned).toBe(false);
    expect(pinnedOf(db)).toEqual([{ id, pinned_at: null }]);
  });

  it("pins and unpins several ids", async () => {
    const { history } = await setup();
    const ids: number[] = [];
    for (const text of ["a", "b", "c"]) {
      const id = await newConversation(history);
      await store(history, id, user(0, text), null);
      ids.push(id);
    }
    await history.pin([ids[0] ?? 0, ids[2] ?? 0]);
    expect((await listOf(history)).map((i) => i.pinned)).toEqual([true, true, false]);
    await history.unpin([ids[0] ?? 0, ids[2] ?? 0]);
    expect((await listOf(history)).some((i) => i.pinned)).toBe(false);
  });

  it("pinning an already pinned one keeps its pinned_at", async () => {
    const { history, db } = await setup();
    const id = await newConversation(history);
    await store(history, id, user(0, "q"), null);
    await history.pin([id]);
    const first = pinnedOf(db);
    await history.pin([id]);
    expect(pinnedOf(db)).toEqual(first);
  });

  it("an empty list succeeds with nothing written", async () => {
    const { history, db } = await setup();
    db.fail("run");
    expect(await history.pin([])).toEqual({ kind: "success", data: null });
    expect(await history.unpin([])).toEqual({ kind: "success", data: null });
  });

  it("pin returns a write failure when the database rejects", async () => {
    const { history, db } = await setup();
    db.fail("run");
    expect(await history.pin([1])).toEqual({ kind: "storage_failure", cause: "write" });
  });

  it("unpin returns a write failure when the database rejects", async () => {
    const { history, db } = await setup();
    db.fail("run");
    expect(await history.unpin([1])).toEqual({ kind: "storage_failure", cause: "write" });
  });
});

describe("remove", () => {
  // Conversation gone: a playlist only it references, a saved one, and one shared with a kept conversation; plus one unreferenced.
  async function withPlaylists() {
    const ctx = await setup();
    const { history, unsaved } = ctx;
    const gone = await newConversation(history);
    await store(history, gone, user(0, "gone"), null);
    await store(history, gone, playlistEntry(1, "only", "gone", { state: "failed" }), 0, true);
    await store(history, gone, playlistEntry(2, "saved", "gone", { state: "failed" }), 0, true);
    await store(history, gone, playlistEntry(3, "shared", "gone", { state: "failed" }), 0, true);
    const kept = await newConversation(history);
    await store(history, kept, user(0, "kept"), null);
    await store(history, kept, playlistEntry(1, "shared", "kept", { state: "failed" }), 0, true);
    for (const id of ["only", "saved", "shared", "loose"]) unsaved.put(unsavedPlaylist(id));
    unsaved.markSaved("saved", "p-saved");
    await unsaved.idle();
    return { ...ctx, gone, kept };
  }

  it("deletes the conversations, their messages and the unsaved playlists only they reference", async () => {
    const { history, db, unsaved, gone, kept } = await withPlaylists();
    expect(await history.remove([gone])).toEqual({ kind: "success", data: null });
    expect(db.raw.prepare("SELECT id FROM ai_conversations").all()).toEqual([{ id: kept }]);
    expect(count(db, "ai_messages")).toEqual({ n: 2 });
    expect(db.raw.prepare("SELECT id FROM ai_playlists ORDER BY id").all()).toEqual([
      { id: "loose" },
      { id: "saved" },
      { id: "shared" },
    ]);
    expect(unsaved.get("only")).toBeNull();
    expect(unsaved.get("shared")?.id).toBe("shared");
    expect(unsaved.get("loose")?.id).toBe("loose");
    expect(unsaved.savedIdOf("saved")).toBe("p-saved");
  });

  it("removes one and several ids", async () => {
    const { history, db } = await setup();
    const ids: number[] = [];
    for (const text of ["a", "b", "c"]) {
      const id = await newConversation(history);
      await store(history, id, user(0, text), null);
      ids.push(id);
    }
    await history.remove([ids[0] ?? 0]);
    expect(count(db, "ai_conversations")).toEqual({ n: 2 });
    await history.remove([ids[1] ?? 0, ids[2] ?? 0]);
    expect(count(db, "ai_conversations")).toEqual({ n: 0 });
    expect(count(db, "ai_messages")).toEqual({ n: 0 });
  });

  it("an empty list succeeds and changes nothing", async () => {
    const { history, db } = await setup();
    const id = await newConversation(history);
    await store(history, id, user(0, "a"), null);
    db.fail("transaction");
    expect(await history.remove([])).toEqual({ kind: "success", data: null });
    expect(count(db, "ai_conversations")).toEqual({ n: 1 });
  });

  it("a failed transaction deletes nothing and the store forgets nothing", async () => {
    const { history, db, unsaved, gone } = await withPlaylists();
    db.fail("transaction");
    expect(await history.remove([gone])).toEqual({ kind: "storage_failure", cause: "write" });
    expect(count(db, "ai_conversations")).toEqual({ n: 2 });
    expect(count(db, "ai_messages")).toEqual({ n: 6 });
    expect(count(db, "ai_playlists")).toEqual({ n: 4 });
    expect(unsaved.get("only")?.id).toBe("only");
  });

  it("a failure in the middle of the transaction rolls back and the store forgets nothing", async () => {
    const { history, db, unsaved, gone } = await withPlaylists();
    db.fail("run");
    expect(await history.remove([gone])).toEqual({ kind: "storage_failure", cause: "write" });
    expect(count(db, "ai_conversations")).toEqual({ n: 2 });
    expect(count(db, "ai_messages")).toEqual({ n: 6 });
    expect(count(db, "ai_playlists")).toEqual({ n: 4 });
    expect(unsaved.get("only")?.id).toBe("only");
  });

  it("a put queued before remove does not write the row back", async () => {
    const { history, db, unsaved } = await setup();
    const id = await newConversation(history);
    await store(history, id, user(0, "a"), null);
    await store(history, id, playlistEntry(1, "queued", "a", { state: "failed" }), 0, true);
    unsaved.put(unsavedPlaylist("queued"));
    expect(await history.remove([id])).toEqual({ kind: "success", data: null });
    await unsaved.idle();
    expect(count(db, "ai_playlists")).toEqual({ n: 0 });
    expect(unsaved.get("queued")).toBeNull();
  });

  it("a put after remove of an id with no row yet writes nothing and is not remembered", async () => {
    const { history, db, unsaved } = await setup();
    const id = await newConversation(history);
    await store(history, id, user(0, "a"), null);
    await store(history, id, playlistEntry(1, "late", "a", { state: "failed" }), 0, true);
    expect(count(db, "ai_playlists")).toEqual({ n: 0 });
    expect(await history.remove([id])).toEqual({ kind: "success", data: null });
    const listener = vi.fn();
    unsaved.subscribe(listener);
    unsaved.put(unsavedPlaylist("late"));
    await unsaved.idle();
    expect(unsaved.get("late")).toBeNull();
    expect(count(db, "ai_playlists")).toEqual({ n: 0 });
    expect(listener).not.toHaveBeenCalled();
  });

  it("a put after a failed remove still works", async () => {
    const { history, db, unsaved } = await setup();
    const id = await newConversation(history);
    await store(history, id, user(0, "a"), null);
    await store(history, id, playlistEntry(1, "late", "a", { state: "failed" }), 0, true);
    db.fail("transaction");
    expect(await history.remove([id])).toEqual({ kind: "storage_failure", cause: "write" });
    unsaved.put(unsavedPlaylist("late"));
    await unsaved.idle();
    expect(unsaved.get("late")?.id).toBe("late");
    expect(count(db, "ai_playlists")).toEqual({ n: 1 });
  });

  it("a saved or shared id is not remembered as removed", async () => {
    const { history, unsaved, gone } = await withPlaylists();
    await history.remove([gone]);
    unsaved.put(unsavedPlaylist("shared"));
    unsaved.put(unsavedPlaylist("saved"));
    await unsaved.idle();
    expect(unsaved.get("shared")?.id).toBe("shared");
    expect(unsaved.get("saved")?.id).toBe("saved");
  });
});

describe("what the AI is sent", () => {
  it("sends only the last 10 messages of a longer stored conversation", async () => {
    const { history } = await setup();
    const id = await newConversation(history);
    for (let i = 0; i < 12; i += 1) {
      await store(history, id, user(i * 2, `question ${String(i)}`), null);
      await store(
        history,
        id,
        { id: i * 2 + 1, role: "ai", kind: "answer", reply: answer },
        i * 2,
        true,
      );
    }
    const read = await history.last();
    if (read.kind !== "success" || read.data === null) throw new Error("no conversation");
    expect(read.data.history).toHaveLength(24);
    const { chat, aiHost } = chatOver({
      type: "answer",
      text: "ok",
      title: null,
      tracks: null,
      cover: null,
    });
    const asked = await chat.ask({
      history: read.data.history,
      message: "the new one",
      context: null,
    });
    expect(asked.kind).toBe("reply");
    const body = JSON.parse(aiHost.requests[0]?.body ?? "") as {
      messages: { role: string; content: string }[];
    };
    // The last 10 turns, cut to start at a user turn: 9, the first one a user turn, the last the new message.
    expect(body.messages).toHaveLength(9);
    expect(body.messages[0]?.role).toBe("user");
    expect(body.messages[8]).toEqual({ role: "user", content: "the new one" });
  });
});

describe("the key", () => {
  it("never reaches the database or the log", async () => {
    const { history, db, unsaved, log } = await setup();
    const { chat } = chatOver(
      {
        type: "playlist",
        text: null,
        title: "Night drive",
        tracks,
        cover: { family: "noche", hue: 5 },
      },
      log,
    );
    const id = await newConversation(history);
    await store(history, id, user(0, "A night mix"), null);
    const asked = await chat.ask({ history: [], message: "A night mix", context: null });
    if (asked.kind !== "reply" || asked.reply.type !== "playlist") throw new Error("no playlist");
    await store(
      history,
      id,
      playlistEntry(1, "ai-1000-1", "A night mix", {
        state: "resolved",
        found: [song("t1")],
        notFound: 9,
      }),
      0,
      true,
    );
    unsaved.put({
      id: "ai-1000-1",
      title: asked.reply.title,
      cover: asked.reply.cover,
      songs: [song("t1")],
    });
    unsaved.markSaved("ai-1000-1", "p-1");
    await unsaved.idle();
    const rows = ["ai_conversations", "ai_messages", "ai_playlists", "schema_migrations"].map(
      (table) => db.raw.prepare(`SELECT * FROM ${table}`).all(),
    );
    const everything = JSON.stringify([rows, log.entries]);
    expect(everything).not.toContain(FAKE_KEY);
    expect(everything).not.toContain(FAKE_KEY.slice(-4));
    expect(everything).toContain("Night drive");
  });
});
