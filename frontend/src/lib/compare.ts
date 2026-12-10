import { useSyncExternalStore } from "react";

// Compare tray: up to 4 event ids, kept in localStorage so it survives navigation.
const KEY = "treknow-compare";
const listeners = new Set<() => void>();
let cache: string[] = read();

function read(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(0, 4) : [];
  } catch {
    return [];
  }
}

function write(ids: string[]) {
  cache = ids.slice(0, 4);
  localStorage.setItem(KEY, JSON.stringify(cache));
  listeners.forEach((l) => l());
}

export function toggleCompare(id: string): boolean {
  if (cache.includes(id)) {
    write(cache.filter((x) => x !== id));
    return true;
  }
  if (cache.length >= 4) return false;
  write([...cache, id]);
  return true;
}

export const clearCompare = () => write([]);

export function useCompare(): string[] {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => cache,
  );
}
