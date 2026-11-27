"use client";

import { useCallback, useSyncExternalStore } from "react";
import type {
  AppStep,
  GpsApp,
  OriginPoint,
  PersistedRouteState,
  RouteStop,
  RouteSummary,
} from "@/types/route";

const STORAGE_KEY = "rota-facil:v1";

const DEFAULT_STATE: PersistedRouteState = {
  currentStep: 1,
  gpsPreference: "waze",
  savedOrigin: null,
  origin: null,
  stops: [],
  returnToOrigin: false,
  routeSummary: null,
};

const listeners = new Set<() => void>();
let initialized = false;
let cachedState: PersistedRouteState = DEFAULT_STATE;

function isValidOrigin(raw: unknown): raw is OriginPoint {
  if (!raw || typeof raw !== "object") return false;
  const obj = raw as Record<string, unknown>;
  return (
    typeof obj.lat === "number" &&
    Number.isFinite(obj.lat) &&
    typeof obj.lon === "number" &&
    Number.isFinite(obj.lon) &&
    typeof obj.label === "string" &&
    obj.label.trim().length > 0
  );
}

function isValidStop(raw: unknown): raw is RouteStop {
  if (!raw || typeof raw !== "object") return false;
  const obj = raw as Record<string, unknown>;
  return (
    typeof obj.id === "string" &&
    obj.id.trim().length > 0 &&
    typeof obj.formatted === "string" &&
    obj.formatted.trim().length > 0 &&
    typeof obj.lat === "number" &&
    Number.isFinite(obj.lat) &&
    typeof obj.lon === "number" &&
    Number.isFinite(obj.lon)
  );
}

function sanitizePersistedState(raw: unknown): PersistedRouteState {
  if (!raw || typeof raw !== "object") return DEFAULT_STATE;
  const obj = raw as Record<string, unknown>;

  const gpsPreference: GpsApp =
    obj.gpsPreference === "google_maps" ? "google_maps" : "waze";
  const savedOrigin = isValidOrigin(obj.savedOrigin) ? obj.savedOrigin : null;
  const origin = isValidOrigin(obj.origin) ? obj.origin : savedOrigin;

  const stops: RouteStop[] = Array.isArray(obj.stops)
    ? obj.stops.filter(isValidStop).map((stop, idx) => ({
        id: stop.id,
        rawInput:
          typeof stop.rawInput === "string" && stop.rawInput.trim()
            ? stop.rawInput
            : stop.formatted,
        formatted: stop.formatted,
        lat: stop.lat,
        lon: stop.lon,
        note: typeof stop.note === "string" ? stop.note : undefined,
        completed: Boolean(stop.completed),
        completedAt:
          typeof stop.completedAt === "number" ? stop.completedAt : undefined,
        sequenceNumber:
          typeof stop.sequenceNumber === "number"
            ? stop.sequenceNumber
            : idx + 1,
      }))
    : [];

  const returnToOrigin = Boolean(obj.returnToOrigin);

  let routeSummary: RouteSummary | null = null;
  if (obj.routeSummary && typeof obj.routeSummary === "object") {
    const sum = obj.routeSummary as Record<string, unknown>;
    if (
      typeof sum.totalDistanceKm === "number" &&
      Number.isFinite(sum.totalDistanceKm) &&
      typeof sum.totalTimeMin === "number" &&
      Number.isFinite(sum.totalTimeMin)
    ) {
      routeSummary = {
        totalDistanceKm: sum.totalDistanceKm,
        totalTimeMin: sum.totalTimeMin,
        usedFallback: Boolean(sum.usedFallback),
      };
    }
  }

  let currentStep: AppStep =
    obj.currentStep === 3
      ? 3
      : obj.currentStep === 2
      ? 2
      : 1;

  if (currentStep === 3 && (!origin || stops.length === 0 || !routeSummary)) {
    currentStep = origin ? 2 : 1;
  } else if (currentStep === 2 && !origin) {
    currentStep = 1;
  }

  return {
    currentStep,
    gpsPreference,
    savedOrigin,
    origin,
    stops,
    returnToOrigin,
    routeSummary,
  };
}

function readFromLocalStorage(): PersistedRouteState {
  if (typeof window === "undefined") return DEFAULT_STATE;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_STATE;
    return sanitizePersistedState(JSON.parse(raw));
  } catch {
    return DEFAULT_STATE;
  }
}

function ensureInitialized() {
  if (initialized || typeof window === "undefined") return;
  initialized = true;
  cachedState = readFromLocalStorage();

  window.addEventListener("storage", (event) => {
    if (event.key === STORAGE_KEY) {
      cachedState = readFromLocalStorage();
      listeners.forEach((listener) => listener());
    }
  });
}

function commitState(next: PersistedRouteState) {
  cachedState = next;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignora erro caso armazenamento esteja cheio ou bloqueado
    }
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  ensureInitialized();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): PersistedRouteState {
  ensureInitialized();
  return cachedState;
}

function getServerSnapshot(): PersistedRouteState {
  return DEFAULT_STATE;
}

export function useRouteStore() {
  const state = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const setStep = useCallback((step: AppStep) => {
    const cur = getSnapshot();
    if (step === 2 && !cur.origin) return;
    if (step === 3 && (!cur.origin || cur.stops.length === 0 || !cur.routeSummary)) {
      return;
    }
    commitState({ ...cur, currentStep: step });
  }, []);

  const setGpsPreference = useCallback((gpsPreference: GpsApp) => {
    const cur = getSnapshot();
    commitState({ ...cur, gpsPreference });
  }, []);

  const selectOrigin = useCallback(
    (origin: OriginPoint, saveAsDefault?: boolean) => {
      const cur = getSnapshot();
      const savedOrigin =
        saveAsDefault === true
          ? origin
          : saveAsDefault === false
          ? null
          : cur.savedOrigin;
      commitState({
        ...cur,
        origin,
        savedOrigin,
      });
    },
    []
  );

  const toggleSaveCurrentOrigin = useCallback((save: boolean) => {
    const cur = getSnapshot();
    commitState({
      ...cur,
      savedOrigin: save && cur.origin ? cur.origin : null,
    });
  }, []);

  const useSavedOrigin = useCallback(() => {
    const cur = getSnapshot();
    if (!cur.savedOrigin) return;
    commitState({
      ...cur,
      origin: cur.savedOrigin,
    });
  }, []);

  const addStop = useCallback((stop: Omit<RouteStop, "sequenceNumber">) => {
    const cur = getSnapshot();
    const nextStops: RouteStop[] = [
      ...cur.stops,
      {
        ...stop,
        completed: false,
        sequenceNumber: cur.stops.length + 1,
      },
    ];
    commitState({
      ...cur,
      stops: nextStops,
    });
  }, []);

  const addStopsBatch = useCallback(
    (newStops: Array<Omit<RouteStop, "sequenceNumber">>) => {
      if (newStops.length === 0) return;
      const cur = getSnapshot();
      const baseIndex = cur.stops.length;
      const appended: RouteStop[] = newStops.map((stop, idx) => ({
        ...stop,
        completed: false,
        sequenceNumber: baseIndex + idx + 1,
      }));
      commitState({
        ...cur,
        stops: [...cur.stops, ...appended],
      });
    },
    []
  );

  const removeStop = useCallback((id: string) => {
    const cur = getSnapshot();
    const filtered = cur.stops
      .filter((s) => s.id !== id)
      .map((s, idx) => ({ ...s, sequenceNumber: idx + 1 }));
    commitState({
      ...cur,
      stops: filtered,
      routeSummary: filtered.length === 0 ? null : cur.routeSummary,
      currentStep:
        cur.currentStep === 3 && filtered.length === 0 ? 2 : cur.currentStep,
    });
  }, []);

  const updateStopNote = useCallback((id: string, note: string) => {
    const cur = getSnapshot();
    commitState({
      ...cur,
      stops: cur.stops.map((s) => (s.id === id ? { ...s, note } : s)),
    });
  }, []);

  const updateStopAddress = useCallback(
    (id: string, formatted: string, rawInput?: string) => {
      const cur = getSnapshot();
      commitState({
        ...cur,
        stops: cur.stops.map((s) =>
          s.id === id
            ? {
                ...s,
                formatted,
                rawInput: rawInput ?? formatted,
              }
            : s
        ),
      });
    },
    []
  );

  const setReturnToOrigin = useCallback((returnToOrigin: boolean) => {
    const cur = getSnapshot();
    commitState({ ...cur, returnToOrigin });
  }, []);

  const applyOptimizedRoute = useCallback(
    (orderedPendingStops: RouteStop[], routeSummary: RouteSummary) => {
      const cur = getSnapshot();
      const completedStops = cur.stops.filter((s) => s.completed);
      const merged = [...orderedPendingStops, ...completedStops].map(
        (stop, idx) => ({
          ...stop,
          sequenceNumber: idx + 1,
        })
      );

      commitState({
        ...cur,
        stops: merged,
        routeSummary,
        currentStep: 3,
      });
    },
    []
  );

  const markStopDelivered = useCallback((id: string) => {
    const cur = getSnapshot();
    commitState({
      ...cur,
      stops: cur.stops.map((s) =>
        s.id === id ? { ...s, completed: true, completedAt: Date.now() } : s
      ),
    });
  }, []);

  const markStopPending = useCallback((id: string) => {
    const cur = getSnapshot();
    commitState({
      ...cur,
      stops: cur.stops.map((s) =>
        s.id === id
          ? { ...s, completed: false, completedAt: undefined }
          : s
      ),
    });
  }, []);

  const bringStopToTop = useCallback((id: string) => {
    const cur = getSnapshot();
    const pending = cur.stops.filter((s) => !s.completed);
    const completed = cur.stops.filter((s) => s.completed);
    const target = pending.find((s) => s.id === id);
    if (!target) return;

    const reorderedPending = [
      target,
      ...pending.filter((s) => s.id !== id),
    ];

    const merged = [...reorderedPending, ...completed].map((s, idx) => ({
      ...s,
      sequenceNumber: idx + 1,
    }));

    commitState({
      ...cur,
      stops: merged,
    });
  }, []);

  const startNewRoute = useCallback(() => {
    const cur = getSnapshot();
    commitState({
      currentStep: 1,
      gpsPreference: cur.gpsPreference,
      savedOrigin: cur.savedOrigin,
      origin: cur.savedOrigin,
      stops: [],
      returnToOrigin: false,
      routeSummary: null,
    });
  }, []);

  return {
    state,
    setStep,
    setGpsPreference,
    selectOrigin,
    toggleSaveCurrentOrigin,
    useSavedOrigin,
    addStop,
    addStopsBatch,
    removeStop,
    updateStopNote,
    updateStopAddress,
    setReturnToOrigin,
    applyOptimizedRoute,
    markStopDelivered,
    markStopPending,
    bringStopToTop,
    startNewRoute,
  };
}
