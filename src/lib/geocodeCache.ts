"use client";

import type {
  AddressSuggestion,
  Coordinates,
  GeocodeBatchFoundItem,
  RouteStop,
} from "@/types/route";

const CACHE_STORAGE_KEY = "rota-facil:geo-cache:v1";
const CACHE_TTL_MS = 14 * 24 * 60 * 60 * 1000;
const MAX_CACHE_ENTRIES = 120;
const MAX_RECENT_STOPS = 40;

interface CachedEntry<T> {
  value: T;
  savedAt: number;
}

interface GeoCacheStore {
  autocomplete: Record<string, CachedEntry<AddressSuggestion[]>>;
  batch: Record<string, CachedEntry<GeocodeBatchFoundItem>>;
  recents: Array<{
    formatted: string;
    rawInput: string;
    lat: number;
    lon: number;
    approximatePosition?: boolean;
    savedAt: number;
  }>;
}

function emptyStore(): GeoCacheStore {
  return { autocomplete: {}, batch: {}, recents: [] };
}

function readCacheStore(): GeoCacheStore {
  if (typeof window === "undefined") return emptyStore();
  try {
    const raw = window.localStorage.getItem(CACHE_STORAGE_KEY);
    if (!raw) return emptyStore();
    const parsed = JSON.parse(raw) as Partial<GeoCacheStore>;
    return {
      autocomplete:
        parsed.autocomplete && typeof parsed.autocomplete === "object"
          ? parsed.autocomplete
          : {},
      batch:
        parsed.batch && typeof parsed.batch === "object" ? parsed.batch : {},
      recents: Array.isArray(parsed.recents) ? parsed.recents : [],
    };
  } catch {
    return emptyStore();
  }
}

function writeCacheStore(store: GeoCacheStore): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignora erro caso armazenamento esteja cheio
  }
}

function normalizeKey(
  text: string,
  near?: Coordinates | null,
  contextHint?: string | null
): string {
  const normText = text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
  const nearPart = near
    ? `${near.lat.toFixed(1)},${near.lon.toFixed(1)}`
    : "br";
  const ctxPart = contextHint
    ? contextHint
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .trim()
    : "";
  return ctxPart ? `${nearPart}|${ctxPart}|${normText}` : `${nearPart}|${normText}`;
}

function pruneMap<T>(
  map: Record<string, CachedEntry<T>>,
  maxEntries: number
): Record<string, CachedEntry<T>> {
  const now = Date.now();
  const entries = Object.entries(map).filter(
    ([, item]) => item && now - item.savedAt <= CACHE_TTL_MS
  );
  if (entries.length <= maxEntries) {
    return Object.fromEntries(entries);
  }
  entries.sort((a, b) => b[1].savedAt - a[1].savedAt);
  return Object.fromEntries(entries.slice(0, maxEntries));
}

export function getCachedAutocomplete(
  query: string,
  near?: Coordinates | null,
  contextHint?: string | null
): AddressSuggestion[] | null {
  const store = readCacheStore();
  const key = normalizeKey(query, near, contextHint);
  const entry = store.autocomplete[key];
  if (!entry || Date.now() - entry.savedAt > CACHE_TTL_MS) {
    return null;
  }
  return entry.value;
}

export function setCachedAutocomplete(
  query: string,
  near: Coordinates | null | undefined,
  suggestions: AddressSuggestion[],
  contextHint?: string | null
): void {
  if (suggestions.length === 0) return;
  const store = readCacheStore();
  const key = normalizeKey(query, near, contextHint);
  store.autocomplete[key] = { value: suggestions, savedAt: Date.now() };
  store.autocomplete = pruneMap(store.autocomplete, MAX_CACHE_ENTRIES);
  writeCacheStore(store);
}

export function getCachedBatchItem(
  cleanLine: string,
  near?: Coordinates | null
): GeocodeBatchFoundItem | null {
  const store = readCacheStore();
  const key = normalizeKey(cleanLine, near);
  const entry = store.batch[key];
  if (!entry || Date.now() - entry.savedAt > CACHE_TTL_MS) {
    return null;
  }
  return {
    ...entry.value,
    id:
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `cached-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  };
}

export function setCachedBatchItem(
  cleanLine: string,
  near: Coordinates | null | undefined,
  item: GeocodeBatchFoundItem
): void {
  const store = readCacheStore();
  const key = normalizeKey(cleanLine, near);
  store.batch[key] = { value: item, savedAt: Date.now() };
  store.batch = pruneMap(store.batch, MAX_CACHE_ENTRIES);
  writeCacheStore(store);
}

export function recordRecentStop(
  stop: Pick<RouteStop, "formatted" | "rawInput" | "lat" | "lon" | "approximatePosition">
): void {
  const store = readCacheStore();
  const norm = stop.formatted.toLowerCase();
  const filtered = store.recents.filter(
    (item) => item.formatted.toLowerCase() !== norm
  );
  filtered.unshift({
    formatted: stop.formatted,
    rawInput: stop.rawInput,
    lat: stop.lat,
    lon: stop.lon,
    approximatePosition: stop.approximatePosition,
    savedAt: Date.now(),
  });
  store.recents = filtered.slice(0, MAX_RECENT_STOPS);
  writeCacheStore(store);
}

export function getMatchingRecentStops(query: string): Array<{
  formatted: string;
  rawInput: string;
  lat: number;
  lon: number;
  approximatePosition?: boolean;
}> {
  const normQuery = query
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

  if (normQuery.length < 2) return [];
  const store = readCacheStore();
  const now = Date.now();

  return store.recents
    .filter((item) => {
      if (now - item.savedAt > CACHE_TTL_MS) return false;
      const normLabel = item.formatted
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase();
      return normLabel.includes(normQuery);
    })
    .slice(0, 3);
}
