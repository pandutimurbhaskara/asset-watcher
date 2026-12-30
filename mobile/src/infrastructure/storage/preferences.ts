interface SimpleStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function getWebStorage(): SimpleStorage | null {
  try {
    const candidate = (globalThis as { localStorage?: SimpleStorage }).localStorage;
    if (candidate && typeof candidate.getItem === "function" && typeof candidate.setItem === "function") {
      return candidate;
    }
  } catch {
    return null;
  }
  return null;
}

export function readPreference(key: string): string | null {
  const storage = getWebStorage();
  if (!storage) return null;
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

export function writePreference(key: string, value: string): void {
  const storage = getWebStorage();
  if (!storage) return;
  try {
    storage.setItem(key, value);
  } catch {
    // Ignore storage quota / private mode failures.
  }
}
