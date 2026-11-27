"use client";

import { Check } from "lucide-react";
import type { AppStep } from "@/types/route";

interface StepIndicatorProps {
  currentStep: AppStep;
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
  canAccessStep2,
  canAccessStep3,
  onSelectStep,
}: StepIndicatorProps) {
  return (
    <nav
      aria-label="Etapas do roteiro"
      className="border-b border-slate-200 bg-white"
    >
      <div className="mx-auto grid max-w-md grid-cols-3 gap-1.5 px-3 py-2">
        {STEPS.map((step) => {
          const isActive = currentStep === step.id;
          const isCompleted = currentStep > step.id;
          const isEnabled =
            step.id === 1 ||
            (step.id === 2 && canAccessStep2) ||
            (step.id === 3 && canAccessStep3);

          return (
            <button
              key={step.id}
              type="button"
              disabled={!isEnabled}
              onClick={() => onSelectStep(step.id)}
              aria-current={isActive ? "step" : undefined}
              className={`flex min-h-[48px] items-center justify-center gap-1 rounded-xl border px-2 text-sm font-bold transition active:scale-[0.98] ${
                isActive
                  ? "border-emerald-600 bg-emerald-600 text-white shadow-sm"
                  : isCompleted
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                  : isEnabled
                  ? "border-slate-200 bg-white text-slate-800 hover:bg-slate-50"
                  : "cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400"
              }`}
            >
              {isCompleted && (
                <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
              )}
              <span className="truncate">{step.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
