"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Home,
  Navigation,
  PartyPopper,
  PlusCircle,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { ConfirmClearModal } from "@/components/ConfirmClearModal";
import {
  buildGpsDeepLink,
  buildOriginReturnDeepLink,
} from "@/lib/addressUtils";
import type {
  GpsApp,
  OriginPoint,
  RouteStop,
  RouteSummary,
} from "@/types/route";

interface StepDeliveryProps {
  origin: OriginPoint;
  stops: RouteStop[];
  gpsPreference: GpsApp;
  returnToOrigin: boolean;
  routeSummary: RouteSummary;
  onMarkDelivered: (id: string) => void;
  onMarkPending: (id: string) => void;
  onBringToTop: (id: string) => void;
  onAddMoreStops: () => void;
  onStartNewRoute: () => void;
}

export function StepDelivery({
  origin,
  stops,
  gpsPreference,
  returnToOrigin,
  routeSummary,
  onMarkDelivered,
  onMarkPending,
  onBringToTop,
  onAddMoreStops,
  onStartNewRoute,
}: StepDeliveryProps) {
  const [undoStop, setUndoStop] = useState<{
    id: string;
    label: string;
  } | null>(null);
  const [showCompleted, setShowCompleted] = useState(false);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const pendingStops = stops.filter((s) => !s.completed);
  const completedStops = stops.filter((s) => s.completed);
  const totalStops = stops.length;
  const completedCount = completedStops.length;
  const progressPercent =
    totalStops > 0 ? Math.round((completedCount / totalStops) * 100) : 0;

  const activeStop = pendingStops[0] ?? null;
  const nextStops = pendingStops.slice(1);
  const gpsButtonLabel =
    gpsPreference === "waze" ? "ABRIR NO WAZE" : "ABRIR NO GOOGLE MAPS";
  const gpsShortName = gpsPreference === "waze" ? "Waze" : "Google Maps";

  const formattedDistance = routeSummary.totalDistanceKm.toLocaleString(
    "pt-BR",
    {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    }
  );

  function handleDeliver(stop: RouteStop) {
    onMarkDelivered(stop.id);
    setUndoStop({ id: stop.id, label: stop.formatted });

    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setUndoStop(null);
      toastTimerRef.current = null;
    }, 5000);
  }

  function handleUndo() {
    if (!undoStop) return;
    onMarkPending(undoStop.id);
    setUndoStop(null);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
  }

  return (
    <section aria-labelledby="step-delivery-title" className="space-y-4 pb-24">
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1
            id="step-delivery-title"
            className="text-lg font-extrabold text-slate-900"
          >
            {pendingStops.length > 0
              ? `Faltam ${pendingStops.length} de ${totalStops} ${
                  totalStops === 1 ? "entrega" : "entregas"
                }`
              : `${totalStops} de ${totalStops} concluídas`}
          </h1>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-sm font-bold text-slate-800">
            {formattedDistance} km • ~{routeSummary.totalTimeMin} min
          </span>
        </div>

        <div
          className="mt-3 h-3 w-full overflow-hidden rounded-full bg-slate-200"
          role="progressbar"
          aria-valuenow={progressPercent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Progresso das entregas"
        >
          <div
            className="h-full rounded-full bg-emerald-600 transition-all duration-300"
            style={{ width: `${progressPercent}%` }}
          />
        </div>

        {routeSummary.usedFallback && (
          <p className="mt-2 text-sm font-medium text-slate-600">
            Roteiro ordenado por proximidade (modo de contingência ativo).
          </p>
        )}
      </div>

      {activeStop ? (
        <div className="rounded-3xl border-2 border-emerald-600 bg-white p-5 shadow-md">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center rounded-xl bg-emerald-600 px-3.5 py-1.5 text-sm font-extrabold tracking-wide text-white">
              PARADA {completedCount + 1}
            </span>
            <span className="text-sm font-bold text-slate-500">
              Próxima entrega
            </span>
          </div>

          <p className="mt-3 text-xl font-extrabold leading-snug text-slate-900">
            {activeStop.formatted}
          </p>

          {activeStop.note && activeStop.note.trim().length > 0 && (
            <div className="mt-3 rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-base font-semibold text-amber-950">
              Observação: {activeStop.note}
            </div>
          )}

          <div className="mt-5 flex flex-col gap-3">
            <a
              href={buildGpsDeepLink(activeStop, gpsPreference)}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-[60px] w-full items-center justify-center gap-2.5 rounded-2xl bg-blue-600 px-4 text-lg font-extrabold text-white shadow-sm transition hover:bg-blue-700 active:scale-[0.98]"
            >
              <Navigation className="h-6 w-6 shrink-0" aria-hidden="true" />
              <span>{gpsButtonLabel}</span>
            </a>

            <button
              type="button"
              onClick={() => handleDeliver(activeStop)}
              className="flex min-h-[60px] w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-4 text-lg font-extrabold text-white shadow-sm transition hover:bg-emerald-700 active:scale-[0.98]"
            >
              <Check className="h-6 w-6 shrink-0" aria-hidden="true" />
              <span>JÁ ENTREGUEI ✓</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="rounded-3xl border-2 border-emerald-500 bg-white p-6 text-center shadow-md">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
            <PartyPopper className="h-9 w-9" aria-hidden="true" />
          </div>
          <h2 className="mt-4 text-2xl font-extrabold text-slate-900">
            Todas as entregas de hoje foram concluídas!
          </h2>
          <p className="mt-1.5 text-base text-slate-600">
            Bom trabalho! Você finalizou todas as {totalStops} paradas da lista.
          </p>

          <div className="mt-5 flex flex-col gap-3">
            {returnToOrigin && (
              <a
                href={buildOriginReturnDeepLink(origin, gpsPreference)}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-2xl bg-blue-600 px-4 text-base font-extrabold text-white shadow-sm active:scale-[0.98]"
              >
                <Home className="h-5 w-5" aria-hidden="true" />
                Voltar para saída no {gpsShortName}
              </a>
            )}

            <button
              type="button"
              onClick={onStartNewRoute}
              className="flex min-h-[60px] w-full items-center justify-center rounded-2xl bg-emerald-600 px-4 text-lg font-extrabold text-white shadow-sm active:scale-[0.98]"
            >
              Começar nova rota
            </button>
          </div>
        </div>
      )}

      {nextStops.length > 0 && (
        <div className="space-y-2.5">
          <h2 className="px-1 text-base font-extrabold uppercase tracking-wide text-slate-700">
            Próximas Paradas ({nextStops.length})
          </h2>

          {nextStops.map((stop, idx) => (
            <div
              key={stop.id}
              className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <span className="inline-block rounded-lg bg-slate-100 px-2.5 py-0.5 text-xs font-extrabold text-slate-700">
                    Parada {completedCount + idx + 2}
                  </span>
                  <p className="mt-1.5 text-base font-bold leading-snug text-slate-900">
                    {stop.formatted}
                  </p>
                  {stop.note && stop.note.trim().length > 0 && (
                    <p className="mt-1 text-sm text-slate-600">
                      Obs.: {stop.note}
                    </p>
                  )}
                </div>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2">
                <a
                  href={buildGpsDeepLink(stop, gpsPreference)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl bg-blue-50 px-3 text-sm font-extrabold text-blue-700 transition hover:bg-blue-100 active:scale-[0.98]"
                >
                  <Navigation className="h-4 w-4 shrink-0" aria-hidden="true" />
                  Abrir no GPS
                </a>
                <button
                  type="button"
                  onClick={() => onBringToTop(stop.id)}
                  className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm font-extrabold text-slate-800 transition hover:bg-slate-100 active:scale-[0.98]"
                >
                  <ArrowUp className="h-4 w-4 shrink-0" aria-hidden="true" />
                  Fazer agora
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {returnToOrigin && pendingStops.length > 0 && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="min-w-0">
            <p className="text-xs font-extrabold uppercase tracking-wide text-slate-500">
              Retorno no final
            </p>
            <p className="truncate text-base font-bold text-slate-900">
              {origin.label}
            </p>
          </div>
          <a
            href={buildOriginReturnDeepLink(origin, gpsPreference)}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-[48px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-blue-50 px-3 text-sm font-extrabold text-blue-700 active:scale-[0.98]"
          >
            <Navigation className="h-4 w-4" aria-hidden="true" />
            GPS
          </a>
        </div>
      )}

      {completedStops.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <button
            type="button"
            onClick={() => setShowCompleted((prev) => !prev)}
            aria-expanded={showCompleted}
            className="flex min-h-[56px] w-full items-center justify-between gap-2 px-4 py-3 text-left"
          >
            <div className="flex items-center gap-2">
              <CheckCircle2
                className="h-5 w-5 text-emerald-600"
                aria-hidden="true"
              />
              <span className="text-base font-extrabold text-slate-800">
                Entregas Concluídas ({completedStops.length})
              </span>
            </div>
            {showCompleted ? (
              <ChevronUp className="h-5 w-5 text-slate-500" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-5 w-5 text-slate-500" aria-hidden="true" />
            )}
          </button>

          {showCompleted && (
            <div className="space-y-2.5 border-t border-slate-200 p-3.5">
              {completedStops.map((stop) => (
                <div
                  key={stop.id}
                  className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3"
                >
                  <p className="text-base font-semibold text-slate-600 line-through">
                    {stop.formatted}
                  </p>
                  <button
                    type="button"
                    onClick={() => onMarkPending(stop.id)}
                    className="flex min-h-[48px] w-full items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 text-sm font-extrabold text-amber-950 active:scale-[0.98]"
                  >
                    <RotateCcw className="h-4 w-4" aria-hidden="true" />
                    Voltar para pendente
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="flex flex-col gap-2.5 pt-2">
        <button
          type="button"
          onClick={onAddMoreStops}
          className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-2xl border border-slate-300 bg-white px-4 text-base font-bold text-slate-800 active:scale-[0.98]"
        >
          <PlusCircle className="h-5 w-5 text-emerald-600" aria-hidden="true" />
          Editar ou adicionar mais entregas
        </button>

        <button
          type="button"
          onClick={() => setConfirmClearOpen(true)}
          className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border border-red-200 bg-white px-4 text-base font-bold text-red-600 active:scale-[0.98]"
        >
          <Trash2 className="h-5 w-5" aria-hidden="true" />
          Nova Rota / Limpar Tudo
        </button>
      </div>

      {undoStop && (
        <div
          role="status"
          aria-live="polite"
          className="fixed inset-x-0 bottom-3 z-40 mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl bg-slate-900 px-4 py-3 text-white shadow-xl"
        >
          <p className="min-w-0 truncate text-sm font-semibold">
            Entrega concluída!
          </p>
          <button
            type="button"
            onClick={handleUndo}
            className="min-h-[44px] shrink-0 rounded-xl bg-amber-500 px-4 text-sm font-extrabold text-slate-950 active:scale-[0.98]"
          >
            Desfazer
          </button>
        </div>
      )}

      <ConfirmClearModal
        isOpen={confirmClearOpen}
        onCancel={() => setConfirmClearOpen(false)}
        onConfirm={() => {
          setConfirmClearOpen(false);
          onStartNewRoute();
        }}
      />
    </section>
  );
}
