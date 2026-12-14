// apps/mobile/test/adapters/secureStore.test.ts
//
// Tests for the secure store adapter.
//
// Tested:
// - createAiKeyStoreAdapter over a mocked expo-secure-store
//
// What is covered:
// - the AI key written, read and removed with its own storage key and keychain service, unlocked-this-device-only and no authentication prompt
// - the AI key's storage key and keychain service never being the session's
// - null when no key is stored, a library rejection reaching core as a rejection
// - the AI key store being the secure store only: async storage, mocked, is never called
// - Not applicable: the real Keychain and Keystore behavior, because the library is mocked (checked by hand on a device)
//
// Run with: pnpm --filter @beatly/mobile test -- adapters/secureStore
//
// SEE: apps/mobile/src/adapters/secureStore.ts

import { beforeEach, describe, expect, it, jest } from "@jest/globals";

import type * as AdapterModule from "../../src/adapters/secureStore.ts";

type Adapter = typeof AdapterModule;

const KEY = "sk-ant-FAKE-not-a-real-key-0000";

const asyncStorage = {
  getItem: jest.fn(),
  setItem: jest.fn(),
  removeItem: jest.fn(),
};
const items = new Map<string, string>();
const getItemAsync = jest.fn<(key: string, options?: object) => Promise<string | null>>();
const setItemAsync = jest.fn<(key: string, value: string, options?: object) => Promise<void>>();
const deleteItemAsync = jest.fn<(key: string, options?: object) => Promise<void>>();

function load(): Adapter {
  jest.resetModules();
  jest.doMock("@react-native-async-storage/async-storage", () => ({
    __esModule: true,
    default: asyncStorage,
  }));
  jest.doMock("expo-secure-store", () => ({
    WHEN_UNLOCKED_THIS_DEVICE_ONLY: "when-unlocked-this-device-only",
    getItemAsync,
    setItemAsync,
    deleteItemAsync,
  }));
  return jest.requireActual<Adapter>("../../src/adapters/secureStore.ts");
}

beforeEach(() => {
  items.clear();
  getItemAsync.mockReset();
  getItemAsync.mockImplementation((key) => Promise.resolve(items.get(key) ?? null));
  setItemAsync.mockReset();
  setItemAsync.mockImplementation((key, value) => {
    items.set(key, value);
    return Promise.resolve();
  });
  deleteItemAsync.mockReset();
  deleteItemAsync.mockImplementation((key) => {
    items.delete(key);
    return Promise.resolve();
  });
});

describe("createAiKeyStoreAdapter", () => {
  it("writes, reads and removes the AI key with its own storage key and keychain service, unlocked-this-device-only and no authentication prompt", async () => {
    const adapter = load();
    const store = adapter.createAiKeyStoreAdapter();
    const options = {
      keychainService: adapter.AI_KEY_KEYCHAIN_SERVICE,
      keychainAccessible: "when-unlocked-this-device-only",
    };

    await store.write(KEY);
    expect(await store.read()).toBe(KEY);
    await store.remove();

    expect(setItemAsync).toHaveBeenCalledWith(adapter.AI_KEY_STORAGE_KEY, KEY, options);
    expect(getItemAsync).toHaveBeenCalledWith(adapter.AI_KEY_STORAGE_KEY, options);
    expect(deleteItemAsync).toHaveBeenCalledWith(adapter.AI_KEY_STORAGE_KEY, options);
    for (const call of [
      setItemAsync.mock.calls[0]?.[2],
      getItemAsync.mock.calls[0]?.[1],
      deleteItemAsync.mock.calls[0]?.[1],
    ]) {
      expect(call).toEqual(options);
      expect(call).not.toHaveProperty("requireAuthentication");
    }
    expect(items.size).toBe(0);
  });

  it("stores the AI key apart from the session: a different storage key and keychain service", () => {
    const adapter = load();
    expect(adapter.AI_KEY_STORAGE_KEY).not.toBe("beatly-session");
    expect(adapter.AI_KEY_KEYCHAIN_SERVICE).not.toBe("beatly-session");
  });

  it("reads null when no key is stored", async () => {
    const store = load().createAiKeyStoreAdapter();
    expect(await store.read()).toBeNull();
  });

  it("rejects when the library rejects, so core turns it into an outcome", async () => {
    const store = load().createAiKeyStoreAdapter();
    getItemAsync.mockRejectedValue(new Error("keystore down"));
    setItemAsync.mockRejectedValue(new Error("keystore down"));
    deleteItemAsync.mockRejectedValue(new Error("keystore down"));
    await expect(store.read()).rejects.toThrow("keystore down");
    await expect(store.write(KEY)).rejects.toThrow("keystore down");
    await expect(store.remove()).rejects.toThrow("keystore down");
  });

  it("never touches async storage: the AI key store is the secure store only", async () => {
    const store = load().createAiKeyStoreAdapter();
    await store.write(KEY);
    await store.read();
    await store.remove();
    expect(setItemAsync).toHaveBeenCalledTimes(1);
    expect(getItemAsync).toHaveBeenCalledTimes(1);
    expect(deleteItemAsync).toHaveBeenCalledTimes(1);
    expect(asyncStorage.getItem).not.toHaveBeenCalled();
    expect(asyncStorage.setItem).not.toHaveBeenCalled();
    expect(asyncStorage.removeItem).not.toHaveBeenCalled();
  });
});
