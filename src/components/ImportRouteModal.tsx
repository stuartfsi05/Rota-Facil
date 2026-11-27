"use client";

import { useEffect, useRef } from "react";
import { MapPin, Share2, X } from "lucide-react";
import type { SharedRoutePayload } from "@/lib/routeShare";

interface ImportRouteModalProps {
  payload: SharedRoutePayload | null;
  hasActiveStops: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ImportRouteModal({
  payload,
  hasActiveStops,
  onConfirm,
  onCancel,
}: ImportRouteModalProps) {
  const confirmButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!payload) return;
    confirmButtonRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [payload, onCancel]);

  if (!payload) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-route-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/70 p-3 sm:items-center"
      onClick={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
    >
      <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-400">
              <Share2 className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="import-route-title"
                className="text-xl font-extrabold text-slate-900 dark:text-slate-50"
              >
                Roteiro compartilhado
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                Pronto para abrir direto no GPS.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Fechar importação"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-slate-100 text-slate-700 active:scale-[0.98] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <X className="h-6 w-6" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 space-y-2 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-800/70">
          <div className="flex items-start gap-2">
            <MapPin
              className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Saída
              </p>
              <p className="text-base font-bold text-slate-900 dark:text-slate-50">
                {payload.origin.label}
              </p>
            </div>
          </div>
          <p className="text-sm font-extrabold text-emerald-800 dark:text-emerald-300">
            {payload.stops.length}{" "}
            {payload.stops.length === 1
              ? "entrega neste roteiro"
              : "entregas neste roteiro"}
          </p>
        </div>

        {hasActiveStops && (
          <p className="mt-3 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-950 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-100">
            Atenção: você já tem entregas abertas neste celular. Carregar este
            link vai substituir a lista atual.
          </p>
        )}

        <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <button
            type="button"
            onClick={onCancel}
            className="flex min-h-[56px] w-full items-center justify-center rounded-2xl border border-slate-300 bg-white px-4 text-base font-bold text-slate-800 active:scale-[0.98] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            Cancelar
          </button>
          <button
            ref={confirmButtonRef}
            type="button"
            onClick={onConfirm}
            className="flex min-h-[56px] w-full items-center justify-center rounded-2xl bg-emerald-600 px-4 text-base font-extrabold text-white shadow-sm active:scale-[0.98]"
          >
            Carregar roteiro
          </button>
        </div>
      </div>
    </div>
  );
}
