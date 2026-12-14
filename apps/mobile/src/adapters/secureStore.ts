// INFO: the secure store adapter: the AI key's importer of expo-secure-store (the session's store stays in auth.ts). It implements the AI key store port with its own key and keychain service, readable only while the device is unlocked and never migrated to another device, with no authentication prompt (ADR 038).
import type { AiKeyStorePort } from "@beatly/core";
import * as SecureStore from "expo-secure-store";

export const AI_KEY_STORAGE_KEY = "beatly-ai-api-key";
export const AI_KEY_KEYCHAIN_SERVICE = "beatly-ai-key";

// The same options on every call: an item written with a keychain service is only found with it.
const aiKeyOptions: SecureStore.SecureStoreOptions = {
  keychainService: AI_KEY_KEYCHAIN_SERVICE,
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

export function createAiKeyStoreAdapter(): AiKeyStorePort {
  return {
    read: () => SecureStore.getItemAsync(AI_KEY_STORAGE_KEY, aiKeyOptions),
    write: (key) => SecureStore.setItemAsync(AI_KEY_STORAGE_KEY, key, aiKeyOptions),
    remove: () => SecureStore.deleteItemAsync(AI_KEY_STORAGE_KEY, aiKeyOptions),
  };
}
