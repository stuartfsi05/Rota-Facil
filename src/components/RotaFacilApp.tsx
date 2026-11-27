"use client";

import { useState } from "react";
import { Header } from "@/components/Header";
import { HelpModal } from "@/components/HelpModal";
import { StepDelivery } from "@/components/StepDelivery";
import { StepIndicator } from "@/components/StepIndicator";
import { StepOrigin } from "@/components/StepOrigin";
import { StepStops } from "@/components/StepStops";
import { useRouteStore } from "@/hooks/useRouteStore";

export function RotaFacilApp() {
  const {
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
  } = useRouteStore();

  const [helpOpen, setHelpOpen] = useState(false);

  const canAccessStep2 = Boolean(state.origin);
  const canAccessStep3 = Boolean(
    state.origin && state.stops.length > 0 && state.routeSummary
  );

  return (
    <div className="min-h-dvh bg-slate-50 text-slate-900">
      <Header
        gpsPreference={state.gpsPreference}
        onChangeGpsPreference={setGpsPreference}
        onOpenHelp={() => setHelpOpen(true)}
      />

      <StepIndicator
        currentStep={state.currentStep}
        canAccessStep2={canAccessStep2}
        canAccessStep3={canAccessStep3}
        onSelectStep={setStep}
      />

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
            returnToOrigin={state.returnToOrigin}
            onChangeOriginClick={() => setStep(1)}
            onAddStop={addStop}
            onAddStopsBatch={addStopsBatch}
            onRemoveStop={removeStop}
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
            returnToOrigin={state.returnToOrigin}
            routeSummary={state.routeSummary}
            onMarkDelivered={markStopDelivered}
            onMarkPending={markStopPending}
            onBringToTop={bringStopToTop}
            onAddMoreStops={() => setStep(2)}
            onStartNewRoute={startNewRoute}
          />
        )}
      </main>

      <HelpModal isOpen={helpOpen} onClose={() => setHelpOpen(false)} />
    </div>
  );
}
