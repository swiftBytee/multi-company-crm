const isBrowser = () => typeof window !== "undefined";

function get<T = string>(key: string): T | null;
function get<T>(key: string, fallback: T): T;
function get<T = string>(key: string, fallback?: T): T | null {
  if (!isBrowser()) return fallback !== undefined ? fallback : null;
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return fallback !== undefined ? fallback : null;
    return JSON.parse(raw) as T;
  } catch {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return fallback !== undefined ? fallback : null;
    return raw as unknown as T;
  }
}

export const storageService = {
  get,
  set(key: string, value: unknown): void {
    if (!isBrowser()) return;
    if (value === null || value === undefined) {
      window.localStorage.removeItem(key);
      return;
    }
    window.localStorage.setItem(key, typeof value === "string" ? value : JSON.stringify(value));
  },
  remove(key: string): void {
    if (!isBrowser()) return;
    window.localStorage.removeItem(key);
  },
  getRaw(key: string): string | null {
    if (!isBrowser()) return null;
    return window.localStorage.getItem(key);
  },
  setRaw(key: string, value: string): void {
    if (!isBrowser()) return;
    window.localStorage.setItem(key, value);
  },
};
