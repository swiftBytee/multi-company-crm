const isBrowser = () => typeof window !== "undefined";

export const storageService = {
  get<T = string>(key: string): T | null {
    if (!isBrowser()) return null;
    try {
      const raw = window.localStorage.getItem(key);
      if (raw === null) return null;
      return JSON.parse(raw) as T;
    } catch {
      return window.localStorage.getItem(key) as unknown as T;
    }
  },
  set(key: string, value: unknown): void {
    if (!isBrowser()) return;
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
};
