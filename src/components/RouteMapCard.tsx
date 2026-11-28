"use client";

import { useMemo, useState } from "react";
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Flag,
  Map as MapIcon,
  MapPin,
} from "lucide-react";
import { buildMultiStopGoogleMapsUrl } from "@/lib/addressUtils";
import { BTN, SURFACE, TEXT } from "@/lib/uiTokens";
import type { OriginPoint, RouteStop } from "@/types/route";

interface RouteMapCardProps {
  origin: OriginPoint;
  stops: RouteStop[];
  activeStopId: string | null;
  returnToOrigin: boolean;
}

interface ProjectedPoint {
  key: string;
  kind: "origin" | "stop";
  x: number;
  y: number;
  label: string;
  stopIndex?: number;
  stop?: RouteStop;
}

const SVG_WIDTH = 360;
const SVG_HEIGHT = 210;
const PAD_X = 30;
const PAD_Y = 26;

function formatLegChip(distanceKm?: number, durationMin?: number): string | null {
  if (distanceKm === undefined || durationMin === undefined) return null;
  const dist = distanceKm.toLocaleString("pt-BR", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  return `+${dist} km • ~${durationMin} min`;
}

export function RouteMapCard({
  origin,
  stops,
  activeStopId,
  returnToOrigin,
}: RouteMapCardProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const pendingStops = useMemo(
    () => stops.filter((s) => !s.completed),
    [stops]
  );

  const projectedPoints = useMemo<ProjectedPoint[]>(() => {
    const raw = [
      {
        key: "origin",
        kind: "origin" as const,
        lat: origin.lat,
        lon: origin.lon,
        label: origin.label,
      },
      ...stops.map((stop, idx) => ({
        key: stop.id,
        kind: "stop" as const,
        lat: stop.lat,
        lon: stop.lon,
        label: stop.formatted,
        stopIndex: idx + 1,
        stop,
      })),
    ];

    const meanLat =
      raw.reduce((sum, p) => sum + p.lat, 0) / Math.max(1, raw.length);
    const cosLat = Math.max(0.2, Math.cos((meanLat * Math.PI) / 180));

    const planar = raw.map((p) => ({
      ...p,
      px: p.lon * cosLat,
      py: -p.lat,
    }));

    const minX = Math.min(...planar.map((p) => p.px));
    const maxX = Math.max(...planar.map((p) => p.px));
    const minY = Math.min(...planar.map((p) => p.py));
    const maxY = Math.max(...planar.map((p) => p.py));

    const spanX = maxX - minX;
    const spanY = maxY - minY;
    const usableW = SVG_WIDTH - PAD_X * 2;
    const usableH = SVG_HEIGHT - PAD_Y * 2;

    if (spanX < 1e-6 && spanY < 1e-6) {
      return planar.map((p, idx) => ({
        key: p.key,
        kind: p.kind,
        x: SVG_WIDTH / 2 + (idx - (planar.length - 1) / 2) * 18,
        y: SVG_HEIGHT / 2,
        label: p.label,
        stopIndex: p.kind === "stop" ? p.stopIndex : undefined,
        stop: p.kind === "stop" ? p.stop : undefined,
      }));
    }

    const scale = Math.min(
      spanX > 1e-6 ? usableW / spanX : usableW,
      spanY > 1e-6 ? usableH / spanY : usableH
    );

    const drawnW = spanX * scale;
    const drawnH = spanY * scale;
    const offsetX = PAD_X + (usableW - drawnW) / 2;
    const offsetY = PAD_Y + (usableH - drawnH) / 2;

    return planar.map((p) => ({
      key: p.key,
      kind: p.kind,
      x: offsetX + (p.px - minX) * scale,
      y: offsetY + (p.py - minY) * scale,
      label: p.label,
      stopIndex: p.kind === "stop" ? p.stopIndex : undefined,
      stop: p.kind === "stop" ? p.stop : undefined,
    }));
  }, [origin, stops]);

  const effectiveSelectedKey = useMemo(() => {
    if (
      selectedKey &&
      projectedPoints.some((point) => point.key === selectedKey)
    ) {
      return selectedKey;
    }
    return activeStopId ?? projectedPoints[1]?.key ?? "origin";
  }, [selectedKey, projectedPoints, activeStopId]);

  const selectedPoint =
    projectedPoints.find((p) => p.key === effectiveSelectedKey) ??
    projectedPoints[0];

  const multiStopMapsUrl = useMemo(
    () => buildMultiStopGoogleMapsUrl(origin, pendingStops, returnToOrigin),
    [origin, pendingStops, returnToOrigin]
  );

  const originPoint = projectedPoints[0];
  const stopPoints = projectedPoints.slice(1);
  const selectedLegText = selectedPoint?.stop
    ? formatLegChip(
        selectedPoint.stop.legDistanceKm,
        selectedPoint.stop.legDurationMin
      )
    : null;

  return (
    <div className={SURFACE.cardCompact}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <MapIcon
            className="h-4 w-4 text-emerald-600 dark:text-emerald-400"
            aria-hidden="true"
          />
          <span className={TEXT.overline}>Sequência da rota</span>
        </div>
        <button
          type="button"
          aria-expanded={isExpanded}
          onClick={() => setIsExpanded((prev) => !prev)}
          className={BTN.tertiary}
        >
          {isExpanded ? (
            <>
              <ChevronUp className="h-4 w-4" aria-hidden="true" />
              Ocultar mapa
            </>
          ) : (
            <>
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
              Ver mapa
            </>
          )}
        </button>
      </div>

      {/* Linha visual contínua da ordem das entregas */}
      <div
        className="mt-2.5 flex items-center gap-1.5 overflow-x-auto pb-1"
        aria-label="Ordem visual das entregas"
      >
        <button
          type="button"
          onClick={() => {
            setSelectedKey("origin");
            setIsExpanded(true);
          }}
          className={`inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg border px-2 text-xs font-extrabold transition ${
            effectiveSelectedKey === "origin" && isExpanded
              ? "border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900"
              : "border-slate-200 bg-slate-100 text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          }`}
        >
          <Flag className="h-3.5 w-3.5" aria-hidden="true" />
          Saída
        </button>

        {stops.map((stop, idx) => {
          const isCurrent = stop.id === activeStopId;
          const isCompleted = Boolean(stop.completed);
          const isSelected = effectiveSelectedKey === stop.id && isExpanded;

          return (
            <div key={stop.id} className="flex shrink-0 items-center gap-1.5">
              <ArrowRight
                className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500"
                aria-hidden="true"
              />
              <button
                type="button"
                onClick={() => {
                  setSelectedKey(stop.id);
                  setIsExpanded(true);
                }}
                aria-label={`Parada ${idx + 1}: ${stop.formatted}`}
                className={`inline-flex min-h-[34px] min-w-[34px] items-center justify-center gap-1 rounded-lg border px-2 text-xs font-extrabold transition ${
                  isSelected
                    ? "border-blue-600 bg-blue-600 text-white shadow-sm"
                    : isCurrent
                    ? "border-emerald-600 bg-emerald-600 text-white shadow-sm"
                    : isCompleted
                    ? "border-emerald-200 bg-emerald-50 text-emerald-700 line-through dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                    : "border-slate-200 bg-white text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                }`}
              >
                {isCompleted ? (
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                ) : null}
                <span>{idx + 1}</span>
              </button>
            </div>
          );
        })}

        {returnToOrigin && (
          <div className="flex shrink-0 items-center gap-1.5">
            <ArrowRight
              className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500"
              aria-hidden="true"
            />
            <span className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-2 text-xs font-bold text-slate-600 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300">
              <Flag className="h-3 w-3" aria-hidden="true" />
              Volta
            </span>
          </div>
        )}
      </div>

      {isExpanded && (
        <div className="mt-3 space-y-2.5 border-t border-slate-200 pt-3 dark:border-slate-800">
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950">
            <svg
              viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
              role="img"
              aria-label="Mapa esquemático dos pontos da rota em sequência"
              className="h-auto w-full select-none"
            >
              {/* Grade sutil de referência */}
              <g stroke="currentColor" className="text-slate-200 dark:text-slate-800" strokeWidth="1">
                <line x1="0" y1="70" x2={SVG_WIDTH} y2="70" />
                <line x1="0" y1="140" x2={SVG_WIDTH} y2="140" />
                <line x1="120" y1="0" x2="120" y2={SVG_HEIGHT} />
                <line x1="240" y1="0" x2="240" y2={SVG_HEIGHT} />
              </g>

              {/* Indicador discreto de Norte */}
              <text
                x={SVG_WIDTH - 14}
                y="18"
                textAnchor="middle"
                className="fill-slate-400 text-[10px] font-bold dark:fill-slate-500"
              >
                N ↑
              </text>

              {/* Linhas ligando Saída -> Parada 1 -> ... */}
              {stopPoints.map((pt, idx) => {
                const prev = idx === 0 ? originPoint : stopPoints[idx - 1];
                if (!prev) return null;
                const isDone = Boolean(pt.stop?.completed);
                const isCurrent = pt.key === activeStopId;
                return (
                  <line
                    key={`edge-${pt.key}`}
                    x1={prev.x}
                    y1={prev.y}
                    x2={pt.x}
                    y2={pt.y}
                    stroke={
                      isDone
                        ? "#10b981"
                        : isCurrent
                        ? "#2563eb"
                        : "#059669"
                    }
                    strokeOpacity={isDone ? 0.35 : 0.85}
                    strokeWidth={isCurrent ? 4 : 3}
                    strokeLinecap="round"
                  />
                );
              })}

              {/* Retorno à saída pontilhado */}
              {returnToOrigin &&
                stopPoints.length > 0 &&
                originPoint && (
                  <line
                    x1={stopPoints[stopPoints.length - 1].x}
                    y1={stopPoints[stopPoints.length - 1].y}
                    x2={originPoint.x}
                    y2={originPoint.y}
                    stroke="#64748b"
                    strokeOpacity="0.6"
                    strokeWidth="2.5"
                    strokeDasharray="6 5"
                  />
                )}

              {/* Pino da Saída */}
              {originPoint && (
                <g
                  role="button"
                  tabIndex={0}
                  aria-label={`Saída: ${originPoint.label}`}
                  onClick={() => setSelectedKey("origin")}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setSelectedKey("origin");
                    }
                  }}
                  className="cursor-pointer"
                >
                  {effectiveSelectedKey === "origin" && (
                    <circle
                      cx={originPoint.x}
                      cy={originPoint.y}
                      r={18}
                      fill="#2563eb"
                      fillOpacity="0.2"
                    />
                  )}
                  <circle
                    cx={originPoint.x}
                    cy={originPoint.y}
                    r={13}
                    fill="#0f172a"
                    stroke="#ffffff"
                    strokeWidth="2.5"
                  />
                  <text
                    x={originPoint.x}
                    y={originPoint.y + 4}
                    textAnchor="middle"
                    className="fill-white text-[11px] font-extrabold"
                  >
                    S
                  </text>
                </g>
              )}

              {/* Pinos numerados das entregas */}
              {stopPoints.map((pt) => {
                const isCurrent = pt.key === activeStopId;
                const isDone = Boolean(pt.stop?.completed);
                const isSelected = pt.key === effectiveSelectedKey;
                const fill = isCurrent
                  ? "#059669"
                  : isDone
                  ? "#a7f3d0"
                  : "#2563eb";
                const textClass = isDone
                  ? "fill-emerald-950"
                  : "fill-white";

                return (
                  <g
                    key={`pin-${pt.key}`}
                    role="button"
                    tabIndex={0}
                    aria-label={`Parada ${pt.stopIndex}: ${pt.label}`}
                    onClick={() => setSelectedKey(pt.key)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setSelectedKey(pt.key);
                      }
                    }}
                    className="cursor-pointer"
                  >
                    {(isCurrent || isSelected) && (
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r={19}
                        fill={isSelected ? "#2563eb" : "#10b981"}
                        fillOpacity="0.22"
                      />
                    )}
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={13}
                      fill={fill}
                      stroke="#ffffff"
                      strokeWidth="2.5"
                    />
                    <text
                      x={pt.x}
                      y={pt.y + 4}
                      textAnchor="middle"
                      className={`text-[11px] font-extrabold ${textClass}`}
                    >
                      {isDone ? "✓" : pt.stopIndex}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          {selectedPoint && (
            <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 dark:border-slate-800 dark:bg-slate-800/70">
              <MapPin
                className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400"
                aria-hidden="true"
              />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-extrabold tracking-wide text-slate-600 uppercase dark:text-slate-300">
                  {selectedPoint.kind === "origin"
                    ? "Ponto de saída"
                    : `Parada ${selectedPoint.stopIndex}`}
                  {selectedLegText ? ` • ${selectedLegText}` : ""}
                </p>
                <p className="text-sm font-bold text-slate-900 dark:text-slate-50">
                  {selectedPoint.label}
                </p>
              </div>
            </div>
          )}

          {pendingStops.length > 0 && (
            <a
              href={multiStopMapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={BTN.secondaryCompact}
            >
              <ExternalLink className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <span>Ver trajeto completo no Google Maps</span>
            </a>
          )}
        </div>
      )}
    </div>
  );
}
