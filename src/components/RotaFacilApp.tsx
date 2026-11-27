"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { WifiOff } from "lucide-react";
import { Header } from "@/components/Header";
import { HelpModal } from "@/components/HelpModal";
import { ImportRouteModal } from "@/components/ImportRouteModal";
import { StepDelivery } from "@/components/StepDelivery";
import { StepIndicator } from "@/components/StepIndicator";
import { StepOrigin } from "@/components/StepOrigin";
import { StepStops } from "@/components/StepStops";
import { useRouteStore } from "@/hooks/useRouteStore";
import { decodeShareableRoute } from "@/lib/routeShare";
import type { GpsApp } from "@/types/route";

function subscribeOnlineStatus(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

function getOnlineSnapshot(): boolean {
  if (typeof navigator === "undefined") return true;
  return navigator.onLine;
}

function subscribeLocationHash(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("hashchange", callback);
  return () => {
    window.removeEventListener("hashchange", callback);
  };
}

function getLocationHashSnapshot(): string {
  if (typeof window === "undefined") return "";
  return window.location.hash;
}

function clearLocationHash() {
  if (typeof window === "undefined") return;
  window.history.replaceState(
    null,
    "",
    `${window.location.pathname}${window.location.search}`
  );
  window.dispatchEvent(new Event("hashchange"));
}

export function RotaFacilApp() {
  const {
    state,
    setStep,
    setGpsPreference,
    setOrderMode,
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
  } = useRouteStore();

  const [helpOpen, setHelpOpen] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [chromeVisible, setChromeVisible] = useState(true);
  const noticeTimerRef = useRef<number | null>(null);
  const lastScrollYRef = useRef(0);

  const isOnline = useSyncExternalStore(
    subscribeOnlineStatus,
    getOnlineSnapshot,
    () => true
  );
  const currentHash = useSyncExternalStore(
    subscribeLocationHash,
    getLocationHashSnapshot,
    () => ""
  );

  const incomingSharedRoute = useMemo(
    () => decodeShareableRoute(currentHash),
    [currentHash]
  );

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    lastScrollYRef.current = window.scrollY;

    const handleScroll = () => {
      const currentY = window.scrollY;
      const delta = currentY - lastScrollYRef.current;

      if (currentY < 30) {
        setChromeVisible(true);
      } else if (delta > 10 && currentY > 90) {
        setChromeVisible(false);
      } else if (delta < -8) {
        setChromeVisible(true);
      }

      lastScrollYRef.current = currentY;
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  function showNotice(message: string) {
    setStatusNotice(message);
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      setStatusNotice(null);
      noticeTimerRef.current = null;
    }, 2600);
  }

  function handleChangeGps(gps: GpsApp) {
    if (gps === state.gpsPreference) return;
    setGpsPreference(gps);
    showNotice(
      gps === "waze"
        ? "GPS alterado para Waze"
        : "GPS alterado para Google Maps"
    );
  }

  function handleToggleTheme() {
    const nextIsDark = state.theme !== "dark";
    toggleTheme();
    showNotice(nextIsDark ? "Modo escuro ativado" : "Modo claro ativado");
  }

  const canAccessStep2 = Boolean(state.origin);
  const canAccessStep3 = Boolean(
    state.origin && state.stops.length > 0 && state.routeSummary
  );

  return (
    <div className="min-h-dvh bg-slate-50 text-slate-900 transition-colors dark:bg-slate-950 dark:text-slate-50">
      <div
        className={`sticky top-0 z-30 transition-transform duration-200 ${
          chromeVisible ? "translate-y-0" : "-translate-y-full"
        }`}
      >
        <Header
          gpsPreference={state.gpsPreference}
          theme={state.theme}
          compact={state.currentStep === 3}
          onChangeGpsPreference={handleChangeGps}
          onToggleTheme={handleToggleTheme}
          onOpenHelp={() => setHelpOpen(true)}
        />

        <StepIndicator
          currentStep={state.currentStep}
          stopsCount={state.stops.length}
          canAccessStep2={canAccessStep2}
          canAccessStep3={canAccessStep3}
          onSelectStep={(step) => {
            setChromeVisible(true);
            setStep(step);
          }}
        />
      </div>

      {!isOnline && (
        <div
          role="status"
          aria-live="polite"
          className="border-b border-amber-300 bg-amber-50 px-3 py-2 text-amber-950 dark:border-amber-800 dark:bg-amber-950/70 dark:text-amber-100"
        >
          <div className="mx-auto flex max-w-md items-center gap-2 text-sm font-bold">
            <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              Sem internet agora — seu roteiro salvo e os botões de GPS
              continuam funcionando.
            </span>
          </div>
        </div>
      )}

      <main className="mx-auto max-w-md px-3 py-4">
        {state.currentStep === 1 && (
          <StepOrigin
            origin={state.origin}
            savedOrigin={state.savedOrigin}
            onSelectOrigin={selectOrigin}
            onToggleSaveCurrentOrigin={toggleSaveCurrentOrigin}
            onUseSavedOrigin={useSavedOrigin}
            onContinue={() => setStep(2)}
          />
        )}

        {state.currentStep === 2 && state.origin && (
          <StepStops
            origin={state.origin}
            stops={state.stops}
            orderMode={state.orderMode ?? "auto"}
            returnToOrigin={state.returnToOrigin}
            onChangeOriginClick={() => setStep(1)}
            onChangeOrderMode={setOrderMode}
            onAddStop={addStop}
            onAddStopsBatch={addStopsBatch}
            onRemoveStop={removeStop}
            onRestoreStop={restoreStop}
            onMoveStop={moveStop}
            onUpdateStopNote={updateStopNote}
            onUpdateStopAddress={updateStopAddress}
            onToggleReturnToOrigin={setReturnToOrigin}
            onRouteOptimized={applyOptimizedRoute}
          />
        )}

        {state.currentStep === 3 && state.origin && state.routeSummary && (
          <StepDelivery
            origin={state.origin}
            stops={state.stops}
            gpsPreference={state.gpsPreference}
            orderMode={state.orderMode ?? "auto"}
            returnToOrigin={state.returnToOrigin}
            routeSummary={state.routeSummary}
            needsReoptimization={Boolean(state.needsReoptimization)}
            onReoptimized={applyOptimizedRoute}
            onMarkDelivered={markStopDelivered}
            onMarkPending={markStopPending}
            onBringToTop={bringStopToTop}
            onSkipStop={skipStopForLater}
            onUnskipStop={unskipStopToTop}
            onAddMoreStops={() => setStep(2)}
            onStartNewRoute={startNewRoute}
          />
        )}
      </main>

      {statusNotice && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed inset-x-0 top-20 z-40 mx-auto flex max-w-md justify-center px-4"
        >
          <div className="rounded-full bg-slate-900 px-4 py-2 text-sm font-bold text-white shadow-lg dark:border dark:border-slate-700 dark:bg-slate-800">
            {statusNotice}
          </div>
        </div>
      )}

      <HelpModal
        isOpen={helpOpen}
        theme={state.theme}
        onToggleTheme={handleToggleTheme}
        onClose={() => setHelpOpen(false)}
      />

      <ImportRouteModal
        payload={incomingSharedRoute}
        hasActiveStops={state.stops.length > 0}
        onConfirm={() => {
          if (incomingSharedRoute) {
            importSharedRoute(incomingSharedRoute);
            showNotice("Roteiro compartilhado carregado!");
          }
          clearLocationHash();
        }}
        onCancel={() => {
          clearLocationHash();
        }}
      />
    </div>
  );
}
