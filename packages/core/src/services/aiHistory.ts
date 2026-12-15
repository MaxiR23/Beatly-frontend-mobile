// INFO: the AI history service: the chat's conversations and messages in the local database (the db port, tables ai_conversations and ai_messages), read back validated with zod, so the chat continues the most recently updated conversation after the app was closed; plus the place of an answer, reserved when the question is sent and filled when it lands (also after the chat closed), the vote of a playlist message, the space the history uses, the list of conversations (pinned first, then by last update), one conversation by id, its name and pin, the removal of some conversations with their unsaved playlists, and the delete of all (Delete history, sign out), which also empties the unsaved playlists store. It stores what the chat draws and nothing of the key or the account; a failure is a typed storage outcome, logged by event name, op and cause only, never a text, a reply, a song or a title; never throws (ADR 039 (i)).
import { z } from "zod";

import type { MigrateOutcome } from "../db/migrations.ts";
import {
  aiConversationListRowSchema,
  aiConversationRowSchema,
  aiConversationTitleSchema,
  aiMessageRowSchema,
  aiStoredReplySchema,
  aiStoredResolutionSchema,
  type AiConversationListItem,
  type AiHistoryEntry,
  type AiPlaylistVote,
  type AiMessageRow,
  type AiResolution,
} from "../domain/aiHistory.ts";
import type { DbExecutor, DbPort, SqlValue } from "../ports/db.ts";
import type { LogPort } from "../ports/log.ts";
import type { AiUnsavedPlaylists } from "./aiUnsavedPlaylists.ts";
import type { AiChatMessage } from "./aiChat.ts";
import type { AiReply } from "../domain/aiReply.ts";
import type { AiProviderId } from "./aiProvider.ts";
import type { StorageFailure } from "./recentSearches.ts";

export type AiHistoryOutcome<T> = { readonly kind: "success"; readonly data: T } | StorageFailure;

// A rename rejected locally (a title over the limit after trimming) is invalid; it is an expected outcome, not logged.
export type AiRenameOutcome = AiHistoryOutcome<null> | { readonly kind: "invalid" };

export interface AiConversationRef {
  readonly id: number;
  readonly createdAt: number;
}

export interface AiConversation extends AiConversationRef {
  readonly provider: AiProviderId | null;
  readonly model: string | null;
  // The drawn entries, in seq order.
  readonly entries: readonly AiHistoryEntry[];
  // The history sent to the AI: per AI entry with a reply (answer, playlist, refusal), in seq order, the user message it answers then the reply; failed ones are not in it.
  readonly history: readonly AiChatMessage[];
}

export interface AiHistoryUsage {
  readonly conversations: number;
  readonly bytes: number;
}

export interface AiHistoryService {
  // The conversation to continue: the most recently updated by the user (start, append, reserve; a late fill does not move it), pinned or not, with its entries in seq order, or null when there is none (an expected empty).
  last(): Promise<AiHistoryOutcome<AiConversation | null>>;
  // The conversations with at least one message: pinned first (by pinned_at, latest first), then by last update, latest first; each with its name (the custom one, else its first user message trimmed). No conversations is an empty list.
  list(): Promise<AiHistoryOutcome<readonly AiConversationListItem[]>>;
  // One conversation by id with its entries in seq order, or null when it is gone (an expected empty).
  open(id: number): Promise<AiHistoryOutcome<AiConversation | null>>;
  // Names a conversation: the title is trimmed and kept (1 to AI_CONVERSATION_TITLE_MAX characters); empty after trimming resets it to the default; over the limit is invalid and nothing is written; an unknown id writes nothing.
  rename(id: number, title: string): Promise<AiRenameOutcome>;
  // Pins conversations; one already pinned keeps its place; an empty list or an unknown id writes nothing.
  pin(ids: readonly number[]): Promise<AiHistoryOutcome<null>>;
  // Unpins conversations; an empty list or an unknown id writes nothing.
  unpin(ids: readonly number[]): Promise<AiHistoryOutcome<null>>;
  // Deletes for good, with no restore: the screens own the 4 second undo. They hide the rows at once and call remove when the time runs out, when the screen is left or when the app goes to the background; Deshacer only shows the rows again and calls nothing. Deleting the open conversation leaves the chat to start a new one, as with "New conversation": an append or reserve aimed at a removed conversation writes nothing, and a late fill reports false. One transaction deletes the conversations, their messages and the unsaved playlists only they reference (saved ones stay), found from the messages so an id with no row yet is included; the unsaved store forgets them, and ignores a later put of one, only when it succeeded.
  remove(ids: readonly number[]): Promise<AiHistoryOutcome<null>>;
  // A new, empty conversation; the previous ones stay.
  start(): Promise<AiHistoryOutcome<AiConversationRef>>;
  // Stores one entry; forSeq is the user message an AI entry answers (null for a user entry); a reply's provider and model also become the conversation's.
  append(
    conversationId: number,
    entry: AiHistoryEntry,
    forSeq: number | null,
    by: { readonly provider: AiProviderId; readonly model: string } | null,
  ): Promise<AiHistoryOutcome<null>>;
  // Sending a question: one transaction stores the user's message (null on a retry, whose message is stored) and reserves the place of its answer, an AI row of kind unanswered at answer.seq that answers answer.forSeq; an answer that never lands leaves it unanswered.
  reserve(
    conversationId: number,
    question: Extract<AiHistoryEntry, { role: "user" }> | null,
    answer: { readonly seq: number; readonly forSeq: number },
  ): Promise<AiHistoryOutcome<null>>;
  // The answer of a reserved place, also after the chat closed: replaces that unanswered row, and only it, and sets the conversation's provider and model when the reply has them, but never its updated_at (a late answer moves nothing); true when it was there, false when the place is gone (a retry, Delete history or sign out removed it), and then nothing is written.
  fill(
    conversationId: number,
    entry: Exclude<AiHistoryEntry, { role: "user" }>,
    forSeq: number,
    by: { readonly provider: AiProviderId; readonly model: string } | null,
  ): Promise<AiHistoryOutcome<boolean>>;
  // The user's vote on a playlist message; written only on a playlist row with no vote yet, so a stored vote is never replaced.
  setVote(
    conversationId: number,
    seq: number,
    vote: AiPlaylistVote,
  ): Promise<AiHistoryOutcome<null>>;
  // Retry: deletes the refusal, invalid, unanswered and key_rejected rows that answer that user message.
  removeAnswers(conversationId: number, forSeq: number): Promise<AiHistoryOutcome<null>>;
  // resolveAgain: replaces a playlist entry's resolution.
  setResolution(
    conversationId: number,
    seq: number,
    resolution: AiResolution,
  ): Promise<AiHistoryOutcome<null>>;
  // The conversations with at least one message and the UTF-8 bytes of every text column of the three tables.
  usage(): Promise<AiHistoryOutcome<AiHistoryUsage>>;
  // Delete history and sign out: the store's queued writes settle, one transaction deletes the three tables, and the unsaved store forgets only when it succeeded.
  clear(): Promise<AiHistoryOutcome<null>>;
}

class RowSchemaError extends Error {}

function parseRows<T>(schema: z.ZodType<T>, rows: unknown): T {
  const parsed = schema.safeParse(rows);
  if (!parsed.success) throw new RowSchemaError("row does not match its schema");
  return parsed.data;
}

function parseJson<T>(schema: z.ZodType<T>, raw: string | null): T {
  if (raw === null) throw new RowSchemaError("a JSON column is null");
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new RowSchemaError("a column is not JSON");
  }
  return parseRows(schema, json);
}

const FAILED_KINDS = "('refusal','invalid','unanswered','key_rejected')";

const USAGE_SQL = `SELECT
  (SELECT COUNT(*) FROM ai_conversations c WHERE EXISTS
    (SELECT 1 FROM ai_messages m WHERE m.conversation_id = c.id)) AS conversations,
  (SELECT COALESCE(SUM(COALESCE(length(CAST(provider AS BLOB)), 0) + COALESCE(length(CAST(model AS BLOB)), 0) + COALESCE(length(CAST(title AS BLOB)), 0)), 0) FROM ai_conversations)
  + (SELECT COALESCE(SUM(length(CAST(role AS BLOB)) + length(CAST(kind AS BLOB)) + COALESCE(length(CAST(text AS BLOB)), 0) + COALESCE(length(CAST(reply AS BLOB)), 0) + COALESCE(length(CAST(provider AS BLOB)), 0) + COALESCE(length(CAST(model AS BLOB)), 0) + COALESCE(length(CAST(playlist_id AS BLOB)), 0) + COALESCE(length(CAST(resolution AS BLOB)), 0) + COALESCE(length(CAST(vote AS BLOB)), 0) + COALESCE(length(CAST(vote_reason AS BLOB)), 0)), 0) FROM ai_messages)
  + (SELECT COALESCE(SUM(length(CAST(id AS BLOB)) + length(CAST(title AS BLOB)) + length(CAST(cover AS BLOB)) + length(CAST(songs AS BLOB)) + COALESCE(length(CAST(saved_id AS BLOB)), 0)), 0) FROM ai_playlists) AS bytes`;

const inList = (ids: readonly unknown[]): string => ids.map(() => "?").join(", ");

const LIST_SQL = `SELECT c.id, c.created_at, c.updated_at, c.title, c.pinned_at,
  (SELECT m.text FROM ai_messages m WHERE m.conversation_id = c.id AND m.role = 'user' ORDER BY m.seq LIMIT 1) AS first_text,
  EXISTS (SELECT 1 FROM ai_messages m WHERE m.conversation_id = c.id AND m.kind = 'playlist') AS has_playlist
FROM ai_conversations c
WHERE EXISTS (SELECT 1 FROM ai_messages m WHERE m.conversation_id = c.id)
ORDER BY c.pinned_at IS NULL, c.pinned_at DESC, c.updated_at DESC, c.id DESC`;

const storedResolutionOf = (resolution: AiResolution): string =>
  JSON.stringify(
    resolution.state === "resolved"
      ? { state: "resolved", found: resolution.found, not_found: resolution.notFound }
      : { state: resolution.state },
  );

async function conversationExists(tx: DbExecutor, id: number): Promise<boolean> {
  const rows = parseRows(
    z.array(z.object({ id: z.number().int() })),
    await tx.all("SELECT id FROM ai_conversations WHERE id = ?", [id]),
  );
  return rows.length > 0;
}

// Marks the conversation as updated at that time: the time of the last thing the user did.
async function touch(tx: DbExecutor, id: number, at: number): Promise<void> {
  await tx.run("UPDATE ai_conversations SET updated_at = ? WHERE id = ?", [at, id]);
}

// Sets the AI of the conversation's last reply, without moving it.
async function setAi(
  tx: DbExecutor,
  id: number,
  by: { readonly provider: AiProviderId; readonly model: string },
): Promise<void> {
  await tx.run("UPDATE ai_conversations SET provider = ?, model = ? WHERE id = ?", [
    by.provider,
    by.model,
    id,
  ]);
}

function resolutionOf(raw: string | null): AiResolution {
  const stored = parseJson(aiStoredResolutionSchema, raw);
  return stored.state === "resolved"
    ? { state: "resolved", found: stored.found, notFound: stored.not_found }
    : { state: stored.state };
}

function voteOf(row: AiMessageRow): AiPlaylistVote | null {
  if (row.vote === null) {
    if (row.vote_reason !== null) throw new RowSchemaError("a reason without a vote");
    return null;
  }
  if (row.vote === "up") {
    if (row.vote_reason !== null) throw new RowSchemaError("an up vote with a reason");
    return { vote: "up" };
  }
  if (row.vote_reason === null) throw new RowSchemaError("a down vote without a reason");
  return { vote: "down", reason: row.vote_reason };
}

// The 11 column values of an ai_messages row, in the order of the INSERT.
function columnsOf(
  conversationId: number,
  entry: AiHistoryEntry,
  forSeq: number | null,
  by: { readonly provider: AiProviderId; readonly model: string } | null,
): SqlValue[] {
  const reply =
    entry.role === "user"
      ? null
      : entry.kind === "refusal"
        ? JSON.stringify({ type: "refusal" })
        : "reply" in entry
          ? JSON.stringify(entry.reply)
          : null;
  return [
    conversationId,
    entry.id,
    entry.role,
    entry.role === "user" ? "text" : entry.kind,
    entry.role === "user" ? entry.text : null,
    reply,
    entry.role === "user" ? null : forSeq,
    entry.role === "ai" && entry.kind === "playlist"
      ? entry.origin.provider
      : (by?.provider ?? null),
    entry.role === "ai" && entry.kind === "playlist" ? entry.origin.model : (by?.model ?? null),
    entry.role === "ai" && entry.kind === "playlist" ? entry.playlistId : null,
    entry.role === "ai" && entry.kind === "playlist" ? storedResolutionOf(entry.resolution) : null,
  ];
}

// The rows of one conversation as the entries the chat draws, and the history the AI is sent.
function entriesOf(rows: readonly AiMessageRow[]): {
  entries: AiHistoryEntry[];
  history: AiChatMessage[];
} {
  const userText = new Map<number, string>();
  for (const row of rows) {
    if (row.role === "user") userText.set(row.seq, row.text ?? "");
  }
  const entries: AiHistoryEntry[] = [];
  const history: AiChatMessage[] = [];
  const answered = (row: AiMessageRow, reply: AiReply): void => {
    const text = row.for_seq === null ? undefined : userText.get(row.for_seq);
    if (text === undefined) return;
    history.push({ role: "user", text }, { role: "assistant", reply });
  };
  for (const row of rows) {
    if (row.vote !== null && row.kind !== "playlist") {
      throw new RowSchemaError("a vote on a row that is not a playlist");
    }
    if (row.role === "user") {
      entries.push({ id: row.seq, role: "user", text: row.text ?? "" });
      continue;
    }
    if (row.kind === "answer") {
      const reply = parseJson(aiStoredReplySchema, row.reply);
      if (reply.type !== "answer") throw new RowSchemaError("an answer row holds another reply");
      entries.push({ id: row.seq, role: "ai", kind: "answer", reply });
      answered(row, reply);
    } else if (row.kind === "playlist") {
      const reply = parseJson(aiStoredReplySchema, row.reply);
      if (reply.type !== "playlist" || row.playlist_id === null || row.model === null) {
        throw new RowSchemaError("a playlist row is incomplete");
      }
      if (row.provider === null) throw new RowSchemaError("a playlist row has no AI");
      entries.push({
        id: row.seq,
        role: "ai",
        kind: "playlist",
        reply,
        playlistId: row.playlist_id,
        origin: {
          prompt: (row.for_seq === null ? undefined : userText.get(row.for_seq)) ?? "",
          provider: row.provider,
          model: row.model,
        },
        resolution: resolutionOf(row.resolution),
        vote: voteOf(row),
      });
      answered(row, reply);
    } else if (row.kind === "text") {
      throw new RowSchemaError("an AI row of kind text");
    } else {
      if (row.for_seq === null) throw new RowSchemaError("a failed answer has no message");
      entries.push({ id: row.seq, role: "ai", kind: row.kind, forId: row.for_seq });
      if (row.kind === "refusal") answered(row, { type: "refusal" });
    }
  }
  return { entries, history };
}

export function createAiHistoryService(deps: {
  db: DbPort;
  log: LogPort;
  migrated: Promise<MigrateOutcome>;
  unsaved: AiUnsavedPlaylists;
  now?: () => number;
}): AiHistoryService {
  const { db, log, migrated, unsaved } = deps;
  const now = deps.now ?? Date.now;

  async function readConversation(
    conversation: z.infer<typeof aiConversationRowSchema>,
  ): Promise<AiConversation> {
    const rows = parseRows(
      z.array(aiMessageRowSchema),
      await db.all("SELECT * FROM ai_messages WHERE conversation_id = ? ORDER BY seq", [
        conversation.id,
      ]),
    );
    const { entries, history } = entriesOf(rows);
    return {
      id: conversation.id,
      createdAt: conversation.created_at,
      provider: conversation.provider,
      model: conversation.model,
      entries,
      history,
    };
  }

  async function run<T>(
    op: "read" | "write",
    work: () => Promise<T>,
  ): Promise<AiHistoryOutcome<T>> {
    const ready = await migrated;
    if (ready.kind !== "success") return ready;
    try {
      return { kind: "success", data: await work() };
    } catch (error) {
      const cause = error instanceof RowSchemaError ? "schema" : op;
      log.warn("ai_history.db_failure", { op, cause });
      return { kind: "storage_failure", cause };
    }
  }

  return {
    last: () =>
      run("read", async () => {
        const conversations = parseRows(
          z.array(aiConversationRowSchema),
          await db.all("SELECT * FROM ai_conversations ORDER BY updated_at DESC, id DESC LIMIT 1"),
        );
        const conversation = conversations[0];
        return conversation === undefined ? null : readConversation(conversation);
      }),

    list: () =>
      run("read", async () => {
        const rows = parseRows(z.array(aiConversationListRowSchema), await db.all(LIST_SQL));
        return rows.map((row): AiConversationListItem => {
          const title = row.title ?? row.first_text?.trim();
          if (title === undefined) throw new RowSchemaError("a listed conversation has no title");
          return {
            id: row.id,
            title,
            kind: row.has_playlist === 1 ? "playlist" : "question",
            createdAt: row.created_at,
            updatedAt: row.updated_at,
            pinned: row.pinned_at !== null,
          };
        });
      }),

    open: (id) =>
      run("read", async () => {
        const conversations = parseRows(
          z.array(aiConversationRowSchema),
          await db.all("SELECT * FROM ai_conversations WHERE id = ?", [id]),
        );
        const conversation = conversations[0];
        return conversation === undefined ? null : readConversation(conversation);
      }),

    start: () =>
      run("write", async () => {
        const box: { ref: AiConversationRef | null } = { ref: null };
        await db.transaction(async (tx) => {
          const at = now();
          await tx.run(
            "INSERT INTO ai_conversations (created_at, updated_at, provider, model) VALUES (?, ?, NULL, NULL)",
            [at, at],
          );
          const rows = parseRows(
            z.array(z.object({ id: z.number().int(), created_at: z.number().int() })),
            await tx.all(
              "SELECT id, created_at FROM ai_conversations WHERE rowid = last_insert_rowid()",
            ),
          );
          const row = rows[0];
          if (row === undefined) throw new RowSchemaError("the new conversation was not found");
          box.ref = { id: row.id, createdAt: row.created_at };
        });
        const ref = box.ref;
        if (ref === null) throw new RowSchemaError("the new conversation was not found");
        return ref;
      }),

    append: (conversationId, entry, forSeq, by) =>
      run("write", async () => {
        const params = columnsOf(conversationId, entry, forSeq, by);
        const at = now();
        await db.transaction(async (tx) => {
          if (!(await conversationExists(tx, conversationId))) return;
          await tx.run(
            `INSERT INTO ai_messages (conversation_id, seq, role, kind, text, reply, for_seq, provider, model, playlist_id, resolution)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            params,
          );
          await touch(tx, conversationId, at);
          if (by !== null) await setAi(tx, conversationId, by);
        });
        return null;
      }),

    reserve: (conversationId, question, answer) =>
      run("write", async () => {
        const at = now();
        await db.transaction(async (tx) => {
          if (!(await conversationExists(tx, conversationId))) return;
          if (question !== null) {
            await tx.run(
              `INSERT INTO ai_messages (conversation_id, seq, role, kind, text, reply, for_seq, provider, model, playlist_id, resolution)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              columnsOf(conversationId, question, null, null),
            );
          }
          await tx.run(
            "INSERT INTO ai_messages (conversation_id, seq, role, kind, for_seq) VALUES (?, ?, 'ai', 'unanswered', ?)",
            [conversationId, answer.seq, answer.forSeq],
          );
          await touch(tx, conversationId, at);
        });
        return null;
      }),

    fill: (conversationId, entry, forSeq, by) =>
      run("write", async () => {
        const values = columnsOf(conversationId, entry, forSeq, by);
        const box: { filled: boolean } = { filled: false };
        await db.transaction(async (tx) => {
          const places = parseRows(
            z.array(z.object({ seq: z.number().int() })),
            await tx.all(
              "SELECT seq FROM ai_messages WHERE conversation_id = ? AND seq = ? AND for_seq = ? AND role = 'ai' AND kind = 'unanswered'",
              [conversationId, entry.id, forSeq],
            ),
          );
          if (places.length === 0) return;
          await tx.run(
            "UPDATE ai_messages SET kind = ?, reply = ?, provider = ?, model = ?, playlist_id = ?, resolution = ? WHERE conversation_id = ? AND seq = ?",
            [
              values[3] ?? null,
              values[5] ?? null,
              values[7] ?? null,
              values[8] ?? null,
              values[9] ?? null,
              values[10] ?? null,
              conversationId,
              entry.id,
            ],
          );
          if (by !== null) await setAi(tx, conversationId, by);
          box.filled = true;
        });
        return box.filled;
      }),

    setVote: (conversationId, seq, vote) =>
      run("write", async () => {
        await db.run(
          "UPDATE ai_messages SET vote = ?, vote_reason = ? WHERE conversation_id = ? AND seq = ? AND kind = 'playlist' AND vote IS NULL",
          [vote.vote, vote.vote === "down" ? vote.reason : null, conversationId, seq],
        );
        return null;
      }),

    removeAnswers: (conversationId, forSeq) =>
      run("write", async () => {
        await db.run(
          `DELETE FROM ai_messages WHERE conversation_id = ? AND for_seq = ? AND kind IN ${FAILED_KINDS}`,
          [conversationId, forSeq],
        );
        return null;
      }),

    setResolution: (conversationId, seq, resolution) =>
      run("write", async () => {
        await db.run(
          "UPDATE ai_messages SET resolution = ? WHERE conversation_id = ? AND seq = ? AND kind = 'playlist'",
          [storedResolutionOf(resolution), conversationId, seq],
        );
        return null;
      }),

    usage: () =>
      run("read", async () => {
        const rows = parseRows(
          z.array(z.object({ conversations: z.number(), bytes: z.number() })),
          await db.all(USAGE_SQL),
        );
        const row = rows[0];
        if (row === undefined) throw new RowSchemaError("the usage query returned no row");
        return { conversations: row.conversations, bytes: row.bytes };
      }),

    rename: async (id, title) => {
      const parsed = aiConversationTitleSchema.safeParse(title);
      if (!parsed.success) return { kind: "invalid" };
      const value = parsed.data === "" ? null : parsed.data;
      return run("write", async () => {
        await db.run("UPDATE ai_conversations SET title = ? WHERE id = ?", [value, id]);
        return null;
      });
    },

    pin: async (ids) => {
      if (ids.length === 0) return { kind: "success", data: null };
      const at = now();
      return run("write", async () => {
        await db.run(
          `UPDATE ai_conversations SET pinned_at = ? WHERE pinned_at IS NULL AND id IN (${inList(ids)})`,
          [at, ...ids],
        );
        return null;
      });
    },

    unpin: async (ids) => {
      if (ids.length === 0) return { kind: "success", data: null };
      return run("write", async () => {
        await db.run(`UPDATE ai_conversations SET pinned_at = NULL WHERE id IN (${inList(ids)})`, [
          ...ids,
        ]);
        return null;
      });
    },

    remove: async (ids) => {
      if (ids.length === 0) return { kind: "success", data: null };
      // What the store queued settles first, so nothing of it writes back what the transaction deletes.
      await unsaved.idle();
      const box: { playlistIds: string[] } = { playlistIds: [] };
      const outcome = await run("write", async () => {
        const marks = inList(ids);
        await db.transaction(async (tx) => {
          // Read from the messages, not from ai_playlists: a late answer's fill can commit before its playlist is put, so the id may have no row yet.
          const playlists = parseRows(
            z.array(z.object({ id: z.string() })),
            await tx.all(
              `SELECT DISTINCT m.playlist_id AS id FROM ai_messages m WHERE m.playlist_id IS NOT NULL
  AND m.conversation_id IN (${marks})
  AND NOT EXISTS (SELECT 1 FROM ai_playlists p WHERE p.id = m.playlist_id AND p.saved_id IS NOT NULL)
  AND NOT EXISTS (SELECT 1 FROM ai_messages o WHERE o.playlist_id = m.playlist_id AND o.conversation_id NOT IN (${marks}))`,
              [...ids, ...ids],
            ),
          );
          const playlistIds = playlists.map((row) => row.id);
          if (playlistIds.length > 0) {
            await tx.run(
              `DELETE FROM ai_playlists WHERE saved_id IS NULL AND id IN (${inList(playlistIds)})`,
              playlistIds,
            );
          }
          await tx.run(`DELETE FROM ai_messages WHERE conversation_id IN (${marks})`, [...ids]);
          await tx.run(`DELETE FROM ai_conversations WHERE id IN (${marks})`, [...ids]);
          box.playlistIds = playlistIds;
        });
        return null;
      });
      // The memory forgets only when the rows are gone: on a failure both stay as they were. The store also remembers these ids as removed, so a late put of one (its answer's fill committed before the removal) writes nothing back.
      if (outcome.kind === "success") unsaved.forgetIds(box.playlistIds);
      return outcome;
    },

    clear: async () => {
      // What the store queued settles first, so nothing of it writes back what the transaction deletes.
      await unsaved.idle();
      const outcome = await run("write", async () => {
        await db.transaction(async (tx) => {
          await tx.run("DELETE FROM ai_messages");
          await tx.run("DELETE FROM ai_conversations");
          await tx.run("DELETE FROM ai_playlists");
        });
        return null;
      });
      // The memory is emptied only when the rows are gone: on a failure both stay as they were.
      if (outcome.kind === "success") unsaved.forget();
      return outcome;
    },
  };
}
