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
  MapPin,
  Navigation,
  PartyPopper,
  PlusCircle,
  RefreshCw,
  RotateCcw,
  Share2,
  Trash2,
} from "lucide-react";
import { ConfirmClearModal } from "@/components/ConfirmClearModal";
import { RouteMapCard } from "@/components/RouteMapCard";
import {
  buildGpsDeepLink,
  buildOriginReturnDeepLink,
  getNavigationDestinationText,
} from "@/lib/addressUtils";
import { resolveEffectiveStartPoint } from "@/lib/reoptimizeHelper";
import { attachEstimatedLegs, haversineDistanceKm } from "@/lib/routeFallback";
import {
  buildWhatsAppRouteMessage,
  encodeShareableRoute,
} from "@/lib/routeShare";
import { BADGE, BTN, SURFACE, TEXT } from "@/lib/uiTokens";
import type {
  GpsApp,
  OptimizeRouteResponse,
  OrderMode,
  OriginPoint,
  RouteStop,
  RouteSummary,
} from "@/types/route";

interface StepDeliveryProps {
  origin: OriginPoint;
  stops: RouteStop[];
  gpsPreference: GpsApp;
  orderMode: OrderMode;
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
  orderMode,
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
  const lastCompletedStop = [...completedStops].sort(
    (a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0)
  )[0] ?? null;

  function estimateSegment(
    from: { lat: number; lon: number },
    to: { lat: number; lon: number }
  ): { km: number; min: number } {
    const straight = haversineDistanceKm(from, to);
    if (straight < 0.02) return { km: 0, min: 0 };
    const km = Math.max(0.1, Math.round(straight * 1.3 * 10) / 10);
    const min = Math.max(1, Math.round((km / 25) * 60));
    return { km, min };
  }

  function formatKm(km: number): string {
    return km.toLocaleString("pt-BR", {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    });
  }

  const remainingMetrics = (() => {
    if (completedCount === 0) {
      return {
        distanceKm: routeSummary.totalDistanceKm,
        timeMin: routeSummary.totalTimeMin,
        isRemainingOnly: false,
      };
    }
    if (pendingStops.length === 0) {
      return { distanceKm: 0, timeMin: 0, isRemainingOnly: true };
    }

    let sumKm = 0;
    let sumMin = 0;

    const firstStart = lastCompletedStop ?? origin;
    const firstLeg =
      pendingStops[0].legDistanceKm !== undefined &&
      pendingStops[0].legDurationMin !== undefined &&
      !lastCompletedStop
        ? {
            km: pendingStops[0].legDistanceKm,
            min: pendingStops[0].legDurationMin,
          }
        : estimateSegment(firstStart, pendingStops[0]);

    sumKm += firstLeg.km;
    sumMin += firstLeg.min;

    for (let i = 1; i < pendingStops.length; i += 1) {
      const s = pendingStops[i];
      const leg =
        s.legDistanceKm !== undefined && s.legDurationMin !== undefined
          ? { km: s.legDistanceKm, min: s.legDurationMin }
          : estimateSegment(pendingStops[i - 1], s);
      sumKm += leg.km;
      sumMin += leg.min;
    }

    if (returnToOrigin) {
      const lastPending = pendingStops[pendingStops.length - 1];
      const retEst = estimateSegment(lastPending, origin);
      sumKm += routeSummary.returnLegDistanceKm ?? retEst.km;
      sumMin += routeSummary.returnLegDurationMin ?? retEst.min;
    }

    return {
      distanceKm: Math.round(sumKm * 10) / 10,
      timeMin: Math.max(1, Math.round(sumMin)),
      isRemainingOnly: true,
    };
  })();

  const activeLegLabel = (() => {
    if (!activeStop) return null;
    if (completedCount === 0) {
      const seg =
        activeStop.legDistanceKm !== undefined &&
        activeStop.legDurationMin !== undefined
          ? { km: activeStop.legDistanceKm, min: activeStop.legDurationMin }
          : estimateSegment(origin, activeStop);
      return `A ${formatKm(seg.km)} km da saída • ~${seg.min} min`;
    }
    if (lastCompletedStop) {
      const seg = estimateSegment(lastCompletedStop, activeStop);
      return `A ${formatKm(seg.km)} km da entrega anterior • ~${seg.min} min`;
    }
    return null;
  })();

  const gpsButtonLabel =
    gpsPreference === "waze" ? "ABRIR NO WAZE" : "ABRIR NO GOOGLE MAPS";
  const gpsShortName = gpsPreference === "waze" ? "Waze" : "Maps";
  const gpsFullName = gpsPreference === "waze" ? "Waze" : "Google Maps";

  const formattedDistance = formatKm(routeSummary.totalDistanceKm);
  const formattedHeaderDistance = formatKm(remainingMetrics.distanceKm);

  const methodExplanation =
    routeSummary.optimizationSource === "manual" ||
    (routeSummary.optimizationSource !== "geoapify" && orderMode === "manual")
      ? "Seguindo a ordem escolhida por você"
      : routeSummary.usedFallback
      ? "Rota ordenada pelas entregas mais próximas"
      : "Rota otimizada pelas ruas mais rápidas";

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

  async function handleRecalculateRoute(forceAuto = false) {
    if (pendingStops.length === 0) return;
    setIsReoptimizing(true);
    setReoptimizeError(null);
    const isManual = !forceAuto && orderMode === "manual" && pendingStops.length > 1;
    try {
      const { startPoint, returnDestination } =
        await resolveEffectiveStartPoint(origin, stops);

      try {
        const res = await fetch("/api/optimize-route", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            origin: startPoint,
            returnToOrigin,
            returnDestination,
            preserveOrder: isManual,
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
          returnLegDistanceKm: data.returnLegDistanceKm,
          returnLegDurationMin: data.returnLegDurationMin,
          optimizationSource: data.optimizationSource,
        });
      } catch {
        if (isManual) {
          const manualFallback = attachEstimatedLegs(
            startPoint,
            pendingStops,
            returnToOrigin,
            returnDestination
          );
          onReoptimized(manualFallback.orderedStops, {
            totalDistanceKm: manualFallback.totalDistanceKm,
            totalTimeMin: manualFallback.totalTimeMin,
            usedFallback: true,
            returnLegDistanceKm: manualFallback.returnLegDistanceKm,
            returnLegDurationMin: manualFallback.returnLegDurationMin,
            optimizationSource: "manual",
          });
          return;
        }
        setReoptimizeError("Sem conexão para recalcular a ordem agora.");
      }
    } finally {
      setIsReoptimizing(false);
    }
  }

  return (
    <section aria-labelledby="step-delivery-title" className="space-y-4 pb-24">
      <div className={SURFACE.card}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 id="step-delivery-title" className={TEXT.sectionTitle}>
            {pendingStops.length > 0
              ? `Faltam ${pendingStops.length} de ${totalStops} ${
                  totalStops === 1 ? "entrega" : "entregas"
                }`
              : `${totalStops} de ${totalStops} concluídas`}
          </h1>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-sm font-bold text-slate-800 dark:bg-slate-800 dark:text-slate-100">
            {remainingMetrics.isRemainingOnly
              ? pendingStops.length > 0
                ? `Restam ${formattedHeaderDistance} km • ~${remainingMetrics.timeMin} min`
                : `${formattedDistance} km rodados`
              : `${formattedDistance} km • ~${routeSummary.totalTimeMin} min`}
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

        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
            {methodExplanation}
          </p>
          {pendingStops.length >= 2 && (
            <button
              type="button"
              disabled={isReoptimizing}
              onClick={() => handleRecalculateRoute(true)}
              className={BTN.tertiary}
            >
              {isReoptimizing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Reotimizar daqui
            </button>
          )}
        </div>
        {reoptimizeError && !needsReoptimization && (
          <p className="mt-1.5 text-xs font-bold text-red-700 dark:text-red-300">
            {reoptimizeError}
          </p>
        )}
      </div>

      {totalStops > 0 && (
        <RouteMapCard
          origin={origin}
          stops={stops}
          activeStopId={activeStop?.id ?? null}
          returnToOrigin={returnToOrigin}
        />
      )}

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
                {orderMode === "manual"
                  ? "Atualize para recalcular a distância da sua ordem manual."
                  : "Atualize para colocar as entregas na menor ordem novamente."}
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
            onClick={() => handleRecalculateRoute(false)}
            className="mt-2.5 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-3 text-sm font-extrabold text-slate-950 active:scale-[0.98] disabled:opacity-60"
          >
            {isReoptimizing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Atualizando...
              </>
            ) : (
              <>
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                {orderMode === "manual"
                  ? "Atualizar rota manual"
                  : "Atualizar ordem da rota"}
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
                <span className={BADGE.warning}>2ª tentativa</span>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => handleCopyAddress(activeStop)}
              aria-label="Copiar endereço desta parada"
              className={BTN.tertiary}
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

          {activeLegLabel && (
            <p className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-blue-50 px-2.5 py-1 text-xs font-extrabold text-blue-800 dark:bg-blue-950/70 dark:text-blue-200">
              <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {activeLegLabel}
            </p>
          )}

          {activeStop.note && activeStop.note.trim().length > 0 && (
            <div className="mt-3 flex items-start gap-2.5 rounded-2xl border-2 border-amber-400 bg-amber-100 px-3.5 py-3 text-base font-bold text-amber-950 dark:border-amber-500 dark:bg-amber-950/80 dark:text-amber-100">
              <AlertTriangle
                className="mt-0.5 h-5 w-5 shrink-0 text-amber-700 dark:text-amber-300"
                aria-hidden="true"
              />
              <span>Atenção: {activeStop.note}</span>
            </div>
          )}

          {/* gap-4 para evitar toques acidentais com o celular no suporte */}
          <div className="mt-5 flex flex-col gap-4">
            <a
              href={buildGpsDeepLink(activeStop, gpsPreference)}
              target="_blank"
              rel="noopener noreferrer"
              className={BTN.heroBlue}
            >
              <Navigation className="h-6 w-6 shrink-0" aria-hidden="true" />
              <span>{gpsButtonLabel}</span>
            </a>

            <button
              type="button"
              onClick={() => handleDeliver(activeStop)}
              className={BTN.heroEmerald}
            >
              <Check className="h-6 w-6 shrink-0" aria-hidden="true" />
              <span>JÁ ENTREGUEI</span>
            </button>
          </div>

          {pendingStops.length > 1 && (
            <button
              type="button"
              onClick={() => handleSkip(activeStop)}
              className={`mt-3.5 min-h-[44px] w-full ${BTN.tertiary}`}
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
                className={BTN.primaryBlue}
              >
                <Home className="h-5 w-5" aria-hidden="true" />
                Voltar para saída no {gpsFullName}
              </a>
            )}

            <button
              type="button"
              onClick={onStartNewRoute}
              className={BTN.heroEmerald}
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

          {nextStops.map((stop, idx) => {
            const prevStop = pendingStops[idx];
            const leg =
              stop.legDistanceKm !== undefined &&
              stop.legDurationMin !== undefined
                ? { km: stop.legDistanceKm, min: stop.legDurationMin }
                : prevStop
                ? estimateSegment(prevStop, stop)
                : null;

            return (
              <div key={stop.id} className={SURFACE.card}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={BADGE.pillNeutral}>
                        Parada {completedCount + idx + 2}
                      </span>
                      {leg && (
                        <span className="inline-block rounded-lg bg-blue-50 px-2 py-0.5 text-xs font-extrabold text-blue-700 dark:bg-blue-950/70 dark:text-blue-300">
                          +{formatKm(leg.km)} km • ~{leg.min} min
                        </span>
                      )}
                      {stop.skippedCount && stop.skippedCount > 0 ? (
                        <span className={BADGE.warning}>2ª tentativa</span>
                      ) : null}
                    </div>
                    <p className="mt-1.5 text-base font-bold leading-snug text-slate-900 dark:text-slate-50">
                      {stop.formatted}
                    </p>
                    {stop.note && stop.note.trim().length > 0 && (
                      <p className="mt-1 text-sm font-semibold text-amber-800 dark:text-amber-300">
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
                    Abrir no {gpsShortName}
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
            );
          })}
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
            {gpsShortName}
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
                  <div className="grid grid-cols-2 gap-2">
                    <a
                      href={buildGpsDeepLink(stop, gpsPreference)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl bg-blue-50 px-2 text-xs font-extrabold text-blue-700 active:scale-[0.98] sm:text-sm dark:bg-blue-950/70 dark:text-blue-300"
                    >
                      <Navigation className="h-4 w-4 shrink-0" aria-hidden="true" />
                      Abrir no {gpsShortName}
                    </a>
                    <button
                      type="button"
                      onClick={() => onMarkPending(stop.id)}
                      className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-2 text-xs font-extrabold text-amber-950 active:scale-[0.98] sm:text-sm dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200"
                    >
                      <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
                      Voltar pendente
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="flex flex-col gap-3 pt-2">
        {pendingStops.length > 0 && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={handleOpenWhatsAppShare}
              className={BTN.secondaryCompact}
            >
              <Share2
                className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400"
                aria-hidden="true"
              />
              Enviar rota no WhatsApp
            </button>
            <button
              type="button"
              onClick={handleCopyShareLink}
              className={BTN.secondaryCompact}
            >
              {copiedRouteLink ? (
                <>
                  <Check className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  Link copiado!
                </>
              ) : (
                <>
                  <Copy className="h-5 w-5 shrink-0 text-slate-600 dark:text-slate-300" aria-hidden="true" />
                  Copiar link da rota
                </>
              )}
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={onAddMoreStops}
          className={BTN.secondaryCompact}
        >
          <PlusCircle className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          Editar ou adicionar mais entregas
        </button>

        <button
          type="button"
          onClick={() => setConfirmClearOpen(true)}
          className={BTN.destructiveOutline}
        >
          <Trash2 className="h-5 w-5 shrink-0" aria-hidden="true" />
          Nova Rota / Limpar Tudo
        </button>
      </div>

      {undoAction && (
        <div className="fixed inset-x-0 bottom-3 z-40 px-3">
          <div role="status" aria-live="polite" className={SURFACE.toast}>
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
