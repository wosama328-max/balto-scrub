/**
 * Client helpers for the anonymous checkout-draft key stored in
 * localStorage. The key is a random UUID that identifies this browser's
 * saved draft so auto-saves upsert the same row instead of creating new
 * rows on every keystroke.
 */

const STORAGE_KEY = "bitora-checkout-draft-key-v1";
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function createUuid(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0"));
  return `${hex.slice(0, 4).join("")}-${hex.slice(4, 6).join("")}-${hex
    .slice(6, 8)
    .join("")}-${hex.slice(8, 10).join("")}-${hex.slice(10, 16).join("")}`;
}

let memoryKey: string | null = null;

/** Returns the current draft key, if one was already stored. */
export function getStoredCheckoutDraftKey(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw && UUID_REGEX.test(raw)) return raw;
  } catch {
    return memoryKey;
  }
  return memoryKey;
}

/** Loads the stored key or creates + persists a fresh one. */
export function getOrCreateCheckoutDraftKey(): string | null {
  if (typeof window === "undefined") return null;
  const existing = getStoredCheckoutDraftKey();
  if (existing) return existing;
  const key = createUuid();
  memoryKey = key;
  try {
    window.localStorage.setItem(STORAGE_KEY, key);
  } catch {
    // Private mode / storage disabled: the in-memory key still lets the
    // current page session upsert one row instead of creating new ones.
  }
  return key;
}

export function clearCheckoutDraftKey(): void {
  memoryKey = null;
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}
