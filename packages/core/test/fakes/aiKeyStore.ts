// INFO: in-memory AI key store port over a single value; a test can make one operation reject, with an error message that carries the stored key.
import type { AiKeyStorePort } from "../../src/ports/aiKey.ts";

type Op = "read" | "write" | "remove";

export interface FakeAiKeyStore {
  readonly port: AiKeyStorePort;
  value: string | null;
  fail(op: Op): void;
}

export function createFakeAiKeyStore(initial: string | null = null): FakeAiKeyStore {
  const failing = new Set<Op>();
  const store: FakeAiKeyStore = {
    value: initial,
    fail: (op) => {
      failing.add(op);
    },
    port: {
      // eslint-disable-next-line @typescript-eslint/require-await -- an async fake turns a guard throw into a rejection, like the real store
      read: async () => {
        if (failing.has("read")) throw new Error(`store down ${String(store.value)}`);
        return store.value;
      },
      // eslint-disable-next-line @typescript-eslint/require-await -- same as read
      write: async (key) => {
        if (failing.has("write")) throw new Error(`store down ${key}`);
        store.value = key;
      },
      // eslint-disable-next-line @typescript-eslint/require-await -- same as read
      remove: async () => {
        if (failing.has("remove")) throw new Error(`store down ${String(store.value)}`);
        store.value = null;
      },
    },
  };
  return store;
}
