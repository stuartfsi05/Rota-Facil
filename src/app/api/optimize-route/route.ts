import { NextRequest, NextResponse } from "next/server";
import {
  fetchGeoapifyJson,
  GEOAPIFY_BASE_URL,
  getGeoapifyApiKey,
} from "@/lib/geoapify";
import { enforceApiProtection } from "@/lib/rateLimit";
import {
  attachEstimatedLegs,
  estimateRoadMetrics,
  optimizeLocally,
} from "@/lib/routeFallback";
import type { OriginPoint, RouteStop } from "@/types/route";

interface OptimizeBody {
  origin?: unknown;
  returnToOrigin?: unknown;
  returnDestination?: unknown;
  preserveOrder?: unknown;
  stops?: unknown;
}

interface RoutePlannerLeg {
  distance?: number;
  time?: number;
  from_waypoint_index?: number;
  to_waypoint_index?: number;
}

interface RoutePlannerAction {
  type?: string;
  job_index?: number;
  job_id?: string;
  waypoint_index?: number;
}

interface RoutePlannerFeature {
  properties?: {
    distance?: number;
    time?: number;
    actions?: RoutePlannerAction[];
    legs?: RoutePlannerLeg[];
  };
}

interface RoutePlannerResponse {
  features?: RoutePlannerFeature[];
}

function metersToLegKm(meters: number): number {
  if (!Number.isFinite(meters) || meters < 20) return 0;
  return Math.max(0.1, Math.round((meters / 1000) * 10) / 10);
}

function secondsToLegMin(seconds: number): number {
  if (!Number.isFinite(seconds) || seconds <= 0) return 0;
  return Math.max(1, Math.round(seconds / 60));
}

function isValidLat(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= -90 &&
    value <= 90
  );
}

function isValidLon(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= -180 &&
    value <= 180
  );
}

function parseOrigin(raw: unknown): OriginPoint | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  if (!isValidLat(obj.lat) || !isValidLon(obj.lon)) return null;
  const label =
    typeof obj.label === "string" && obj.label.trim().length > 0
      ? obj.label.trim()
      : "Ponto de saída";
  return { lat: obj.lat, lon: obj.lon, label };
}

function parseStops(raw: unknown): RouteStop[] | null {
  if (!Array.isArray(raw)) return null;
  const parsed: RouteStop[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") return null;
    const obj = item as Record<string, unknown>;
    if (
      typeof obj.id !== "string" ||
      !obj.id.trim() ||
      !isValidLat(obj.lat) ||
      !isValidLon(obj.lon)
    ) {
      return null;
    }
    const formatted =
      typeof obj.formatted === "string" && obj.formatted.trim().length > 0
        ? obj.formatted.trim()
        : typeof obj.rawInput === "string"
        ? obj.rawInput.trim()
        : "";
    if (!formatted) return null;

    const rawInput =
      typeof obj.rawInput === "string" && obj.rawInput.trim().length > 0
        ? obj.rawInput.trim()
        : formatted;

    parsed.push({
      id: obj.id,
      rawInput,
      formatted,
      lat: obj.lat,
      lon: obj.lon,
      note: typeof obj.note === "string" ? obj.note : undefined,
      completed: Boolean(obj.completed),
      completedAt:
        typeof obj.completedAt === "number" ? obj.completedAt : undefined,
      skippedCount:
        typeof obj.skippedCount === "number" ? obj.skippedCount : undefined,
      approximatePosition: Boolean(obj.approximatePosition),
    });
  }
  return parsed;
}

const MAX_ROUTE_STOPS = 100;

export async function POST(request: NextRequest) {
  const blocked = enforceApiProtection(request, "optimize-route", 20);
  if (blocked) return blocked;

  let body: OptimizeBody;
  try {
    body = (await request.json()) as OptimizeBody;
  } catch {
    return NextResponse.json(
      { error: "Dados do roteiro inválidos. Tente montar novamente." },
      { status: 400 }
    );
  }

  const origin = parseOrigin(body.origin);
  if (!origin) {
    return NextResponse.json(
      { error: "Escolha um ponto de saída válido antes de montar o roteiro." },
      { status: 400 }
    );
  }

  const stops = parseStops(body.stops);
  if (!stops || stops.length === 0) {
    return NextResponse.json(
      { error: "Adicione pelo menos 1 entrega para montar o roteiro." },
      { status: 400 }
    );
  }

  if (stops.length > MAX_ROUTE_STOPS) {
    return NextResponse.json(
      { error: `Envie no máximo ${MAX_ROUTE_STOPS} entregas por roteiro.` },
      { status: 400 }
    );
  }

  const returnToOrigin = Boolean(body.returnToOrigin);
  const returnDestination = parseOrigin(body.returnDestination) ?? origin;
  const preserveOrder = Boolean(body.preserveOrder);

  // Para 1 parada não há necessidade de gastar créditos na API Route Planner
  if (stops.length === 1) {
    const singleResult = attachEstimatedLegs(
      origin,
      stops,
      returnToOrigin,
      returnDestination
    );
    return NextResponse.json({
      ...singleResult,
      usedFallback: false,
      optimizationSource: preserveOrder ? "manual" : "local",
    });
  }

  const apiKey = getGeoapifyApiKey();

  // Quando o usuário escolhe "Manter minha ordem", consulta a API Routing para calcular trechos reais pelas ruas sem alterar a ordem
  if (preserveOrder) {
    if (apiKey && stops.length <= 25) {
      try {
        const points = [
          origin,
          ...stops,
          ...(returnToOrigin ? [returnDestination] : []),
        ];
        const waypointsParam = points.map((p) => `${p.lat},${p.lon}`).join("|");
        const routingData = await fetchGeoapifyJson<RoutePlannerResponse>(
          `${GEOAPIFY_BASE_URL}/routing?waypoints=${encodeURIComponent(
            waypointsParam
          )}&mode=drive&apiKey=${encodeURIComponent(apiKey)}`,
          undefined,
          8000
        );

        const props = routingData.features?.[0]?.properties;
        const legs = Array.isArray(props?.legs) ? props.legs : null;
        if (legs && legs.length >= stops.length) {
          const orderedStops: RouteStop[] = stops.map((stop, idx) => {
            const leg = legs[idx];
            const distM =
              typeof leg?.distance === "number" ? leg.distance : 0;
            const timeS = typeof leg?.time === "number" ? leg.time : 0;
            return {
              ...stop,
              sequenceNumber: idx + 1,
              legDistanceKm: metersToLegKm(distM),
              legDurationMin: secondsToLegMin(timeS),
            };
          });

          const returnLeg =
            returnToOrigin && legs[stops.length] ? legs[stops.length] : null;
          const fallbackMetrics = estimateRoadMetrics(
            origin,
            orderedStops,
            returnToOrigin,
            returnDestination
          );

          const totalDistanceKm =
            typeof props?.distance === "number" &&
            Number.isFinite(props.distance) &&
            props.distance > 0
              ? Math.max(0.1, Math.round((props.distance / 1000) * 10) / 10)
              : fallbackMetrics.totalDistanceKm;

          const totalTimeMin =
            typeof props?.time === "number" &&
            Number.isFinite(props.time) &&
            props.time > 0
              ? Math.max(1, Math.round(props.time / 60))
              : fallbackMetrics.totalTimeMin;

          return NextResponse.json({
            orderedStops,
            totalDistanceKm,
            totalTimeMin,
            ...(returnLeg &&
            typeof returnLeg.distance === "number" &&
            typeof returnLeg.time === "number"
              ? {
                  returnLegDistanceKm: metersToLegKm(returnLeg.distance),
                  returnLegDurationMin: secondsToLegMin(returnLeg.time),
                }
              : {}),
            usedFallback: false,
            optimizationSource: "manual",
          });
        }
      } catch {
        // Fallback para estimativa por trecho preservando a ordem manual
      }
    }

    const manualFallback = attachEstimatedLegs(
      origin,
      stops,
      returnToOrigin,
      returnDestination
    );
    return NextResponse.json({
      ...manualFallback,
      usedFallback: true,
      optimizationSource: "manual",
    });
  }

  if (!apiKey) {
    return NextResponse.json(
      optimizeLocally(origin, stops, returnToOrigin, returnDestination)
    );
  }

  const agentPayload: {
    start_location: [number, number];
    end_location?: [number, number];
  } = {
    start_location: [origin.lon, origin.lat],
  };

  if (returnToOrigin) {
    agentPayload.end_location = [returnDestination.lon, returnDestination.lat];
  }

  const plannerBody = {
    mode: "drive",
    type: "balanced",
    agents: [agentPayload],
    jobs: stops.map((stop) => ({
      id: stop.id,
      location: [stop.lon, stop.lat],
    })),
  };

  try {
    const data = await fetchGeoapifyJson<RoutePlannerResponse>(
      `${GEOAPIFY_BASE_URL}/routeplanner?apiKey=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(plannerBody),
      },
      10000
    );

    const featureProps = data.features?.[0]?.properties;
    const actions = Array.isArray(featureProps?.actions)
      ? featureProps.actions
      : null;

    if (!actions) {
      return NextResponse.json(
        optimizeLocally(origin, stops, returnToOrigin, returnDestination)
      );
    }

    const rawLegs = Array.isArray(featureProps?.legs) ? featureProps.legs : [];
    const hasValidLegs = rawLegs.length > 0;
    const startAction = actions.find((a) => a?.type === "start");
    let prevWpIdx =
      typeof startAction?.waypoint_index === "number"
        ? startAction.waypoint_index
        : 0;

    const orderedStops: RouteStop[] = [];
    const seenIds = new Set<string>();

    for (const action of actions) {
      if (action?.type !== "job") continue;

      let matchedStop: RouteStop | undefined;
      if (
        typeof action.job_index === "number" &&
        Number.isInteger(action.job_index) &&
        action.job_index >= 0 &&
        action.job_index < stops.length
      ) {
        matchedStop = stops[action.job_index];
      } else if (typeof action.job_id === "string") {
        matchedStop = stops.find((s) => s.id === action.job_id);
      }

      if (matchedStop && !seenIds.has(matchedStop.id)) {
        seenIds.add(matchedStop.id);

        let legDistanceKm: number | undefined;
        let legDurationMin: number | undefined;

        if (hasValidLegs && typeof action.waypoint_index === "number") {
          let legDistM = 0;
          let legTimeS = 0;
          let matchedAnyLeg = false;
          for (const leg of rawLegs) {
            if (
              typeof leg.from_waypoint_index === "number" &&
              typeof leg.to_waypoint_index === "number" &&
              leg.from_waypoint_index >= prevWpIdx &&
              leg.to_waypoint_index <= action.waypoint_index
            ) {
              legDistM += typeof leg.distance === "number" ? leg.distance : 0;
              legTimeS += typeof leg.time === "number" ? leg.time : 0;
              matchedAnyLeg = true;
            }
          }
          if (matchedAnyLeg) {
            legDistanceKm = metersToLegKm(legDistM);
            legDurationMin = secondsToLegMin(legTimeS);
          }
          prevWpIdx = action.waypoint_index;
        }

        orderedStops.push({
          ...matchedStop,
          sequenceNumber: orderedStops.length + 1,
          ...(legDistanceKm !== undefined ? { legDistanceKm } : {}),
          ...(legDurationMin !== undefined ? { legDurationMin } : {}),
        });
      }
    }

    if (orderedStops.length !== stops.length) {
      return NextResponse.json(
        optimizeLocally(origin, stops, returnToOrigin, returnDestination)
      );
    }

    const fallbackLegs = attachEstimatedLegs(
      origin,
      orderedStops,
      returnToOrigin,
      returnDestination
    );

    const finalOrderedStops = orderedStops.map((stop, idx) =>
      stop.legDistanceKm !== undefined && stop.legDurationMin !== undefined
        ? stop
        : fallbackLegs.orderedStops[idx]
    );

    let returnLegDistanceKm: number | undefined;
    let returnLegDurationMin: number | undefined;
    if (returnToOrigin) {
      if (hasValidLegs) {
        let retDistM = 0;
        let retTimeS = 0;
        let hasTrailing = false;
        for (const leg of rawLegs) {
          if (
            typeof leg.from_waypoint_index === "number" &&
            leg.from_waypoint_index >= prevWpIdx
          ) {
            retDistM += typeof leg.distance === "number" ? leg.distance : 0;
            retTimeS += typeof leg.time === "number" ? leg.time : 0;
            hasTrailing = true;
          }
        }
        if (hasTrailing) {
          returnLegDistanceKm = metersToLegKm(retDistM);
          returnLegDurationMin = secondsToLegMin(retTimeS);
        }
      }
      if (returnLegDistanceKm === undefined) {
        returnLegDistanceKm = fallbackLegs.returnLegDistanceKm;
        returnLegDurationMin = fallbackLegs.returnLegDurationMin;
      }
    }

    const totalDistanceKm =
      typeof featureProps?.distance === "number" &&
      Number.isFinite(featureProps.distance) &&
      featureProps.distance > 0
        ? Math.max(0.1, Math.round((featureProps.distance / 1000) * 10) / 10)
        : fallbackLegs.totalDistanceKm;

    const totalTimeMin =
      typeof featureProps?.time === "number" &&
      Number.isFinite(featureProps.time) &&
      featureProps.time > 0
        ? Math.max(1, Math.round(featureProps.time / 60))
        : fallbackLegs.totalTimeMin;

    return NextResponse.json({
      orderedStops: finalOrderedStops,
      totalDistanceKm,
      totalTimeMin,
      ...(returnToOrigin && returnLegDistanceKm !== undefined
        ? { returnLegDistanceKm, returnLegDurationMin }
        : {}),
      usedFallback: false,
      optimizationSource: "geoapify",
    });
  } catch {
    return NextResponse.json(
      optimizeLocally(origin, stops, returnToOrigin, returnDestination)
    );
  }
}
