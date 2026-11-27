"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowUp,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Home,
  Loader2,
  Navigation,
  PartyPopper,
  PlusCircle,
  RefreshCw,
  RotateCcw,
  Share2,
  Trash2,
} from "lucide-react";
import { ConfirmClearModal } from "@/components/ConfirmClearModal";
import {
  buildGpsDeepLink,
  buildOriginReturnDeepLink,
  getNavigationDestinationText,
} from "@/lib/addressUtils";
import { resolveEffectiveStartPoint } from "@/lib/reoptimizeHelper";
import {
  buildWhatsAppRouteMessage,
  encodeShareableRoute,
} from "@/lib/routeShare";
import type {
  GpsApp,
  OptimizeRouteResponse,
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
  needsReoptimization: boolean;
  onReoptimized: (orderedStops: RouteStop[], summary: RouteSummary) => void;
  onMarkDelivered: (id: string) => void;
  onMarkPending: (id: string) => void;
  onBringToTop: (id: string) => void;
  onSkipStop: (id: string) => void;
  onUnskipStop: (id: string) => void;
  onAddMoreStops: () => void;
  onStartNewRoute: () => void;
}

export function StepDelivery({
  origin,
  stops,
  gpsPreference,
  returnToOrigin,
  routeSummary,
  needsReoptimization,
  onReoptimized,
  onMarkDelivered,
  onMarkPending,
  onBringToTop,
  onSkipStop,
  onUnskipStop,
  onAddMoreStops,
  onStartNewRoute,
}: StepDeliveryProps) {
  const [undoAction, setUndoAction] = useState<{
    type: "deliver" | "skip";
    id: string;
    message: string;
  } | null>(null);
  const [showCompleted, setShowCompleted] = useState(false);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedRouteLink, setCopiedRouteLink] = useState(false);
  const [isReoptimizing, setIsReoptimizing] = useState(false);
  const [reoptimizeError, setReoptimizeError] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const routeCopyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      if (routeCopyTimerRef.current !== null) {
        window.clearTimeout(routeCopyTimerRef.current);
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

  function scheduleToast(action: {
    type: "deliver" | "skip";
    id: string;
    message: string;
  }) {
    setUndoAction(action);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setUndoAction(null);
      toastTimerRef.current = null;
    }, 5000);
  }

  function handleDeliver(stop: RouteStop) {
    onMarkDelivered(stop.id);
    scheduleToast({
      type: "deliver",
      id: stop.id,
      message: "Entrega concluída!",
    });
  }

  function handleSkip(stop: RouteStop) {
    onSkipStop(stop.id);
    scheduleToast({
      type: "skip",
      id: stop.id,
      message: "Parada movida para o final da fila.",
    });
  }

  function handleUndo() {
    if (!undoAction) return;
    if (undoAction.type === "deliver") {
      onMarkPending(undoAction.id);
    } else {
      onUnskipStop(undoAction.id);
    }
    setUndoAction(null);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
  }

  async function handleCopyAddress(stop: RouteStop) {
    const text = getNavigationDestinationText(stop);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      }
      setCopiedId(stop.id);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedId(null);
        copyTimerRef.current = null;
      }, 2000);
    } catch {
      // Ignora caso o navegador bloqueie clipboard
    }
  }

  function buildShareUrl(): string {
    const token = encodeShareableRoute(
      origin,
      stops,
      returnToOrigin,
      routeSummary
    );
    if (typeof window === "undefined") return `#rota=${token}`;
    return `${window.location.origin}/#rota=${token}`;
  }

  function handleOpenWhatsAppShare() {
    const shareUrl = buildShareUrl();
    const message = buildWhatsAppRouteMessage(
      origin,
      stops,
      routeSummary,
      shareUrl
    );
    window.open(
      `https://wa.me/?text=${encodeURIComponent(message)}`,
      "_blank",
      "noopener,noreferrer"
    );
  }

  async function handleCopyShareLink() {
    const shareUrl = buildShareUrl();
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
      }
      setCopiedRouteLink(true);
      if (routeCopyTimerRef.current !== null) {
        window.clearTimeout(routeCopyTimerRef.current);
      }
      routeCopyTimerRef.current = window.setTimeout(() => {
        setCopiedRouteLink(false);
        routeCopyTimerRef.current = null;
      }, 2500);
    } catch {
      // Ignora erro de permissão
    }
  }

  async function handleRecalculateRoute() {
    if (pendingStops.length === 0) return;
    setIsReoptimizing(true);
    setReoptimizeError(null);
    try {
      const { startPoint, returnDestination } =
        await resolveEffectiveStartPoint(origin, stops);

      const res = await fetch("/api/optimize-route", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          origin: startPoint,
          returnToOrigin,
          returnDestination,
          stops: pendingStops,
        }),
      });
      const data = (await res.json()) as OptimizeRouteResponse;
      if (!res.ok || !Array.isArray(data.orderedStops)) {
        setReoptimizeError(
          data.error || "Não foi possível recalcular agora. Tente novamente."
        );
        return;
      }
      onReoptimized(data.orderedStops, {
        totalDistanceKm: data.totalDistanceKm,
        totalTimeMin: data.totalTimeMin,
        usedFallback: data.usedFallback,
      });
    } catch {
      setReoptimizeError("Sem conexão para recalcular a ordem agora.");
    } finally {
      setIsReoptimizing(false);
    }
  }

  return (
    <section aria-labelledby="step-delivery-title" className="space-y-4 pb-24">
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1
            id="step-delivery-title"
            className="text-lg font-extrabold text-slate-900 dark:text-slate-50"
          >
            {pendingStops.length > 0
              ? `Faltam ${pendingStops.length} de ${totalStops} ${
                  totalStops === 1 ? "entrega" : "entregas"
                }`
              : `${totalStops} de ${totalStops} concluídas`}
          </h1>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-sm font-bold text-slate-800 dark:bg-slate-800 dark:text-slate-100">
            {formattedDistance} km • ~{routeSummary.totalTimeMin} min
          </span>
        </div>

        <div
          className="mt-3 h-3 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"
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
          <p className="mt-2 text-sm font-medium text-slate-600 dark:text-slate-300">
            Roteiro organizado pelos endereços mais próximos de você.
          </p>
        )}
      </div>

      {needsReoptimization && pendingStops.length > 0 && (
        <div
          role="status"
          className="rounded-2xl border border-amber-300 bg-amber-50 p-3.5 dark:border-amber-800 dark:bg-amber-950/60"
        >
          <div className="flex items-start gap-2.5 text-amber-950 dark:text-amber-100">
            <AlertTriangle
              className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400"
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-extrabold">
                Você alterou a lista ou o ponto de saída.
              </p>
              <p className="text-xs">
                Atualize para colocar as entregas na menor ordem novamente.
              </p>
            </div>
          </div>
          {reoptimizeError && (
            <p className="mt-2 text-xs font-bold text-red-700 dark:text-red-300">
              {reoptimizeError}
            </p>
          )}
          <button
            type="button"
            disabled={isReoptimizing}
            onClick={handleRecalculateRoute}
            className="mt-2.5 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-3 text-sm font-extrabold text-slate-950 active:scale-[0.98] disabled:opacity-60"
          >
            {isReoptimizing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Atualizando ordem...
              </>
            ) : (
              <>
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                Atualizar ordem da rota
              </>
            )}
          </button>
        </div>
      )}

      {activeStop ? (
        <div className="rounded-3xl border-2 border-emerald-600 bg-white p-5 shadow-md dark:border-emerald-500 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center rounded-xl bg-emerald-600 px-3.5 py-1.5 text-sm font-extrabold tracking-wide text-white">
                PARADA {completedCount + 1}
              </span>
              {activeStop.skippedCount && activeStop.skippedCount > 0 ? (
                <span className="inline-flex items-center rounded-xl bg-amber-100 px-2.5 py-1 text-xs font-extrabold text-amber-900 dark:bg-amber-950/70 dark:text-amber-200">
                  2ª tentativa
                </span>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => handleCopyAddress(activeStop)}
              aria-label="Copiar endereço desta parada"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-700 transition hover:bg-slate-100 active:scale-[0.98] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              {copiedId === activeStop.id ? (
                <>
                  <Check
                    className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400"
                    aria-hidden="true"
                  />
                  Copiado!
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  Copiar
                </>
              )}
            </button>
          </div>

          <p className="mt-3 text-xl font-extrabold leading-snug text-slate-900 dark:text-slate-50">
            {activeStop.formatted}
          </p>

          {activeStop.note && activeStop.note.trim().length > 0 && (
            <div className="mt-3 rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-base font-semibold text-amber-950 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-100">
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

          {pendingStops.length > 1 && (
            <button
              type="button"
              onClick={() => handleSkip(activeStop)}
              className="mt-3 flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-bold text-slate-700 transition hover:bg-slate-100 active:scale-[0.98] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
              Cliente ausente? Pular para o final
            </button>
          )}
        </div>
      ) : (
        <div className="rounded-3xl border-2 border-emerald-500 bg-white p-6 text-center shadow-md dark:bg-slate-900">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-400">
            <PartyPopper className="h-9 w-9" aria-hidden="true" />
          </div>
          <h2 className="mt-4 text-2xl font-extrabold text-slate-900 dark:text-slate-50">
            Todas as entregas de hoje foram concluídas!
          </h2>
          <p className="mt-1.5 text-base text-slate-600 dark:text-slate-300">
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
          <h2 className="px-1 text-base font-extrabold uppercase tracking-wide text-slate-700 dark:text-slate-300">
            Próximas Paradas ({nextStops.length})
          </h2>

          {nextStops.map((stop, idx) => (
            <div
              key={stop.id}
              className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-block rounded-lg bg-slate-100 px-2.5 py-0.5 text-xs font-extrabold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                      Parada {completedCount + idx + 2}
                    </span>
                    {stop.skippedCount && stop.skippedCount > 0 ? (
                      <span className="inline-block rounded-lg bg-amber-100 px-2 py-0.5 text-xs font-extrabold text-amber-900 dark:bg-amber-950/70 dark:text-amber-200">
                        2ª tentativa
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1.5 text-base font-bold leading-snug text-slate-900 dark:text-slate-50">
                    {stop.formatted}
                  </p>
                  {stop.note && stop.note.trim().length > 0 && (
                    <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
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
                  className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl bg-blue-50 px-3 text-sm font-extrabold text-blue-700 transition hover:bg-blue-100 active:scale-[0.98] dark:bg-blue-950/70 dark:text-blue-300 dark:hover:bg-blue-950"
                >
                  <Navigation className="h-4 w-4 shrink-0" aria-hidden="true" />
                  Abrir no GPS
                </a>
                <button
                  type="button"
                  onClick={() => onBringToTop(stop.id)}
                  className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm font-extrabold text-slate-800 transition hover:bg-slate-100 active:scale-[0.98] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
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
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="min-w-0">
            <p className="text-xs font-extrabold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Retorno no final
            </p>
            <p className="truncate text-base font-bold text-slate-900 dark:text-slate-50">
              {origin.label}
            </p>
          </div>
          <a
            href={buildOriginReturnDeepLink(origin, gpsPreference)}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-[48px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-blue-50 px-3 text-sm font-extrabold text-blue-700 active:scale-[0.98] dark:bg-blue-950/70 dark:text-blue-300"
          >
            <Navigation className="h-4 w-4" aria-hidden="true" />
            GPS
          </a>
        </div>
      )}

      {completedStops.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => setShowCompleted((prev) => !prev)}
            aria-expanded={showCompleted}
            className="flex min-h-[56px] w-full items-center justify-between gap-2 px-4 py-3 text-left"
          >
            <div className="flex items-center gap-2">
              <CheckCircle2
                className="h-5 w-5 text-emerald-600 dark:text-emerald-400"
                aria-hidden="true"
              />
              <span className="text-base font-extrabold text-slate-800 dark:text-slate-100">
                Entregas Concluídas ({completedStops.length})
              </span>
            </div>
            {showCompleted ? (
              <ChevronUp className="h-5 w-5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-5 w-5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
            )}
          </button>

          {showCompleted && (
            <div className="space-y-2.5 border-t border-slate-200 p-3.5 dark:border-slate-800">
              {completedStops.map((stop) => (
                <div
                  key={stop.id}
                  className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/70"
                >
                  <p className="text-base font-semibold text-slate-600 line-through dark:text-slate-400">
                    {stop.formatted}
                  </p>
                  <button
                    type="button"
                    onClick={() => onMarkPending(stop.id)}
                    className="flex min-h-[48px] w-full items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 text-sm font-extrabold text-amber-950 active:scale-[0.98] dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200"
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
        {pendingStops.length > 0 && (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={handleOpenWhatsAppShare}
              className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl border border-emerald-300 bg-emerald-50 px-3 text-sm font-extrabold text-emerald-900 active:scale-[0.98] dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200"
            >
              <Share2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              Enviar rota no WhatsApp
            </button>
            <button
              type="button"
              onClick={handleCopyShareLink}
              className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl border border-slate-300 bg-white px-3 text-sm font-bold text-slate-800 active:scale-[0.98] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              {copiedRouteLink ? (
                <>
                  <Check className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  Link copiado!
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4 shrink-0" aria-hidden="true" />
                  Copiar link da rota
                </>
              )}
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={onAddMoreStops}
          className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-2xl border border-slate-300 bg-white px-4 text-base font-bold text-slate-800 active:scale-[0.98] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        >
          <PlusCircle className="h-5 w-5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          Editar ou adicionar mais entregas
        </button>

        <button
          type="button"
          onClick={() => setConfirmClearOpen(true)}
          className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border border-red-200 bg-white px-4 text-base font-bold text-red-600 active:scale-[0.98] dark:border-red-900 dark:bg-slate-900 dark:text-red-400"
        >
          <Trash2 className="h-5 w-5" aria-hidden="true" />
          Nova Rota / Limpar Tudo
        </button>
      </div>

      {undoAction && (
        <div
          role="status"
          aria-live="polite"
          className="fixed inset-x-0 bottom-3 z-40 mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl bg-slate-900 px-4 py-3 text-white shadow-xl dark:border dark:border-slate-700 dark:bg-slate-800"
        >
          <p className="min-w-0 truncate text-sm font-semibold">
            {undoAction.message}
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
