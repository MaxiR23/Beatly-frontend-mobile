// packages/core/test/services/aiHistory.test.ts
//
// Tests for the AI history service, over the node:sqlite fake with the real migrations.
//
// Tested:
// - last: the newest conversation with every kind of message read back identical, with the history sent to the AI; null when nothing was stored; a read, a schema and a migration failure
// - start: a new empty conversation while the previous stays stored; the first one of an empty database; a write failure
// - append: the AI and the model of the last reply on the conversation; a null AI with no reply; a write failure
// - removeAnswers and setResolution: only the failed answers of that message; the new resolution; nothing changed when there is no failed answer; a write failure
// - reserve: the question and its answer's place stored together, read back as unanswered with Retry; a retry reserves only the place; a write failure that stores neither row; a place already taken
// - fill: the reserved place replaced by each kind of late answer and read back identical; a later message left untouched; the place left unanswered after a restart; false and nothing written when a retry, clear or an earlier fill took the place; a write failure
// - setVote: no vote until one is stored; up and each down reason read back; a stored vote never replaced; a message that is not a playlist unchanged; the vote kept when its send to the backend fails; a write failure; two schema failures of the read
// - usage: the conversations with messages and the UTF-8 bytes of every text column; zero for an empty history; a read failure
// - clear: the three tables (votes included) and the unsaved store emptied, the likes kept; an empty history; a write failure that keeps the rows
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

import { describe, expect, it } from "vitest";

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

  it("continues the newest conversation by created_at after a reopen of the service", async () => {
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
