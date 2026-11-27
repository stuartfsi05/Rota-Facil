"use client";

import { Check } from "lucide-react";
import type { AppStep } from "@/types/route";

interface StepIndicatorProps {
  currentStep: AppStep;
  stopsCount: number;
  canAccessStep2: boolean;
  canAccessStep3: boolean;
  onSelectStep: (step: AppStep) => void;
}

const STEPS: Array<{ id: AppStep; label: string }> = [
  { id: 1, label: "1. Saída" },
  { id: 2, label: "2. Entregas" },
  { id: 3, label: "3. Rota" },
];

export function StepIndicator({
  currentStep,
  stopsCount,
  canAccessStep2,
  canAccessStep3,
  onSelectStep,
}: StepIndicatorProps) {
  return (
    <nav
      aria-label="Etapas do roteiro"
      className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="mx-auto grid max-w-md grid-cols-3 gap-1.5 px-2.5 py-2 sm:px-3">
        {STEPS.map((step) => {
          const isActive = currentStep === step.id;
          const isCompleted = currentStep > step.id;
          const isEnabled =
            step.id === 1 ||
            (step.id === 2 && canAccessStep2) ||
            (step.id === 3 && canAccessStep3);

          const displayLabel =
            step.id === 2 && stopsCount > 0 && !isCompleted
              ? `2. Entregas (${stopsCount})`
              : step.label;

          return (
            <button
              key={step.id}
              type="button"
              disabled={!isEnabled}
              onClick={() => onSelectStep(step.id)}
              aria-current={isActive ? "step" : undefined}
              className={`flex min-h-[48px] items-center justify-center gap-1 rounded-xl border px-1.5 text-xs font-bold transition active:scale-[0.98] sm:px-2 sm:text-sm ${
                isActive
                  ? "border-emerald-600 bg-emerald-600 text-white shadow-sm"
                  : isCompleted
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-950"
                  : isEnabled
                  ? "border-slate-200 bg-white text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                  : "cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-500"
              }`}
            >
              {isCompleted && (
                <Check className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" aria-hidden="true" />
              )}
              <span className="truncate">{displayLabel}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
