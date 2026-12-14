// INFO: the AI key store port: the user's own AI provider key, kept encrypted on this device only, in core's vocabulary and with no library type (ADR 038).
export interface AiKeyStorePort {
  // null when no key is stored. Rejects only if the store cannot be read.
  read(): Promise<string | null>;
  // Replaces any stored key. Rejects only if the store cannot be written.
  write(key: string): Promise<void>;
  // Resolves when the key is gone, also when there was none. Rejects only if the store cannot be written.
  remove(): Promise<void>;
}
