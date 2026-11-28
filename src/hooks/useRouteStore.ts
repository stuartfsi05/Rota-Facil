"use client";

import { useCallback, useSyncExternalStore } from "react";
import type { SharedRoutePayload } from "@/lib/routeShare";
import type {
  AppStep,
  GpsApp,
  OrderMode,
  OriginPoint,
  PersistedRouteState,
  RouteStop,
  RouteSummary,
  ThemeMode,
} from "@/types/route";

const STORAGE_KEY = "rota-facil:v1";

const DEFAULT_STATE: PersistedRouteState = {
  currentStep: 1,
  gpsPreference: "waze",
  theme: "light",
  orderMode: "auto",
  savedOrigin: null,
  origin: null,
  stops: [],
  returnToOrigin: false,
  routeSummary: null,
  needsReoptimization: false,
};

function syncDocumentTheme(theme: ThemeMode) {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("dark", theme === "dark");
}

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
  const theme: ThemeMode = obj.theme === "dark" ? "dark" : "light";
  const orderMode: OrderMode = obj.orderMode === "manual" ? "manual" : "auto";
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
        skippedCount:
          typeof stop.skippedCount === "number" ? stop.skippedCount : undefined,
        approximatePosition: Boolean(stop.approximatePosition),
        legDistanceKm:
          typeof stop.legDistanceKm === "number" &&
          Number.isFinite(stop.legDistanceKm)
            ? stop.legDistanceKm
            : undefined,
        legDurationMin:
          typeof stop.legDurationMin === "number" &&
          Number.isFinite(stop.legDurationMin)
            ? stop.legDurationMin
            : undefined,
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
        returnLegDistanceKm:
          typeof sum.returnLegDistanceKm === "number" &&
          Number.isFinite(sum.returnLegDistanceKm)
            ? sum.returnLegDistanceKm
            : undefined,
        returnLegDurationMin:
          typeof sum.returnLegDurationMin === "number" &&
          Number.isFinite(sum.returnLegDurationMin)
            ? sum.returnLegDurationMin
            : undefined,
        optimizationSource:
          sum.optimizationSource === "geoapify" ||
          sum.optimizationSource === "local" ||
          sum.optimizationSource === "manual"
            ? sum.optimizationSource
            : undefined,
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
    theme,
    orderMode,
    savedOrigin,
    origin,
    stops,
    returnToOrigin,
    routeSummary,
    needsReoptimization: Boolean(obj.needsReoptimization && routeSummary),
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
  syncDocumentTheme(cachedState.theme);

  window.addEventListener("storage", (event) => {
    if (event.key === STORAGE_KEY) {
      cachedState = readFromLocalStorage();
      syncDocumentTheme(cachedState.theme);
      listeners.forEach((listener) => listener());
    }
  });
}

function commitState(next: PersistedRouteState) {
  cachedState = next;
  syncDocumentTheme(next.theme);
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

  const setOrderMode = useCallback((orderMode: OrderMode) => {
    const cur = getSnapshot();
    commitState({
      ...cur,
      orderMode,
      needsReoptimization:
        Boolean(cur.routeSummary) && (cur.orderMode ?? "auto") !== orderMode,
    });
  }, []);

  const setTheme = useCallback((theme: ThemeMode) => {
    const cur = getSnapshot();
    commitState({ ...cur, theme });
  }, []);

  const toggleTheme = useCallback(() => {
    const cur = getSnapshot();
    commitState({
      ...cur,
      theme: cur.theme === "dark" ? "light" : "dark",
    });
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
      const originChanged =
        !cur.origin ||
        cur.origin.lat !== origin.lat ||
        cur.origin.lon !== origin.lon;
      commitState({
        ...cur,
        origin,
        savedOrigin,
        needsReoptimization:
          Boolean(cur.needsReoptimization) ||
          (Boolean(cur.routeSummary) && originChanged),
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
    const originChanged =
      !cur.origin ||
      cur.origin.lat !== cur.savedOrigin.lat ||
      cur.origin.lon !== cur.savedOrigin.lon;
    commitState({
      ...cur,
      origin: cur.savedOrigin,
      needsReoptimization:
        Boolean(cur.needsReoptimization) ||
        (Boolean(cur.routeSummary) && originChanged),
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
      needsReoptimization: Boolean(cur.routeSummary),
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
        needsReoptimization: Boolean(cur.routeSummary),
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
      needsReoptimization: filtered.length > 0 && Boolean(cur.routeSummary),
      currentStep:
        cur.currentStep === 3 && filtered.length === 0 ? 2 : cur.currentStep,
    });
  }, []);

  const restoreStop = useCallback((stop: RouteStop, index: number) => {
    const cur = getSnapshot();
    if (cur.stops.some((s) => s.id === stop.id)) return;
    const clampedIndex = Math.max(0, Math.min(index, cur.stops.length));
    const nextStops = [...cur.stops];
    nextStops.splice(clampedIndex, 0, stop);
    const renumbered = nextStops.map((s, idx) => ({
      ...s,
      sequenceNumber: idx + 1,
    }));
    commitState({
      ...cur,
      stops: renumbered,
      needsReoptimization: Boolean(cur.routeSummary),
    });
  }, []);

  const moveStop = useCallback((id: string, direction: "up" | "down") => {
    const cur = getSnapshot();
    const idx = cur.stops.findIndex((s) => s.id === id);
    if (idx === -1) return;
    const targetIdx = direction === "up" ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= cur.stops.length) return;

    const reordered = [...cur.stops];
    const temp = reordered[idx];
    reordered[idx] = reordered[targetIdx];
    reordered[targetIdx] = temp;

    commitState({
      ...cur,
      stops: reordered.map((s, i) => ({ ...s, sequenceNumber: i + 1 })),
      needsReoptimization: Boolean(cur.routeSummary),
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
    (
      id: string,
      formatted: string,
      rawInput?: string,
      coords?: { lat: number; lon: number; approximatePosition?: boolean }
    ) => {
      const cur = getSnapshot();
      commitState({
        ...cur,
        stops: cur.stops.map((s) =>
          s.id === id
            ? {
                ...s,
                formatted,
                rawInput: rawInput ?? formatted,
                ...(coords
                  ? {
                      lat: coords.lat,
                      lon: coords.lon,
                      approximatePosition: coords.approximatePosition,
                    }
                  : {}),
              }
            : s
        ),
        ...(coords && cur.routeSummary ? { needsReoptimization: true } : {}),
      });
    },
    []
  );

  const setReturnToOrigin = useCallback((returnToOrigin: boolean) => {
    const cur = getSnapshot();
    commitState({
      ...cur,
      returnToOrigin,
      needsReoptimization:
        Boolean(cur.routeSummary) && cur.returnToOrigin !== returnToOrigin,
    });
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
        needsReoptimization: false,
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

  const skipStopForLater = useCallback((id: string) => {
    const cur = getSnapshot();
    const pending = cur.stops.filter((s) => !s.completed);
    const completed = cur.stops.filter((s) => s.completed);
    const target = pending.find((s) => s.id === id);
    if (!target || pending.length <= 1) return;

    const updatedTarget: RouteStop = {
      ...target,
      skippedCount: (target.skippedCount ?? 0) + 1,
    };

    const reorderedPending = [
      ...pending.filter((s) => s.id !== id),
      updatedTarget,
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

  const unskipStopToTop = useCallback((id: string) => {
    const cur = getSnapshot();
    const pending = cur.stops.filter((s) => !s.completed);
    const completed = cur.stops.filter((s) => s.completed);
    const target = pending.find((s) => s.id === id);
    if (!target) return;

    const prevSkipped = Math.max(0, (target.skippedCount ?? 1) - 1);
    const restoredTarget: RouteStop = {
      ...target,
      skippedCount: prevSkipped > 0 ? prevSkipped : undefined,
    };

    const reorderedPending = [
      restoredTarget,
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

  const importSharedRoute = useCallback((payload: SharedRoutePayload) => {
    const cur = getSnapshot();
    commitState({
      currentStep: 3,
      gpsPreference: cur.gpsPreference,
      theme: cur.theme,
      savedOrigin: cur.savedOrigin,
      origin: payload.origin,
      stops: payload.stops,
      returnToOrigin: payload.returnToOrigin,
      routeSummary: payload.routeSummary,
      needsReoptimization: false,
    });
  }, []);

  const startNewRoute = useCallback(() => {
    const cur = getSnapshot();
    commitState({
      currentStep: 1,
      gpsPreference: cur.gpsPreference,
      theme: cur.theme,
      orderMode: "auto",
      savedOrigin: cur.savedOrigin,
      origin: cur.savedOrigin,
      stops: [],
      returnToOrigin: false,
      routeSummary: null,
      needsReoptimization: false,
    });
  }, []);

  return {
    state,
    setStep,
    setGpsPreference,
    setOrderMode,
    setTheme,
    toggleTheme,
    selectOrigin,
    toggleSaveCurrentOrigin,
    useSavedOrigin,
    addStop,
    addStopsBatch,
    removeStop,
    restoreStop,
    moveStop,
    updateStopNote,
    updateStopAddress,
    setReturnToOrigin,
    applyOptimizedRoute,
    markStopDelivered,
    markStopPending,
    bringStopToTop,
    skipStopForLater,
    unskipStopToTop,
    importSharedRoute,
    startNewRoute,
  };
}
