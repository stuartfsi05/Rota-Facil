"use client";

import { useEffect, useRef } from "react";
import { MapPin, Share2, X } from "lucide-react";
import { BADGE, BTN, SURFACE, TEXT } from "@/lib/uiTokens";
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
      className={SURFACE.modalOverlay}
      onClick={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
    >
      <div className={SURFACE.modalPanel}>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className={BADGE.modalIconEmerald}>
              <Share2 className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <h2 id="import-route-title" className={TEXT.modalTitle}>
                Roteiro compartilhado
              </h2>
              <p className={TEXT.modalSubtitle}>
                Pronto para abrir direto no GPS.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Fechar importação"
            className={BTN.modalClose}
          >
            <X className="h-6 w-6" aria-hidden="true" />
          </button>
        </div>

        <div className={`mt-4 space-y-2 ${SURFACE.cardSubtle}`}>
          <div className="flex items-start gap-2">
            <MapPin
              className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className={TEXT.overline}>Saída</p>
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

        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={onCancel}
            className={BTN.secondary}
          >
            Cancelar
          </button>
          <button
            ref={confirmButtonRef}
            type="button"
            onClick={onConfirm}
            className={BTN.modalPrimaryEmerald}
          >
            Carregar roteiro
          </button>
        </div>
      </div>
    </div>
  );
}
