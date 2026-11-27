import { NextRequest, NextResponse } from "next/server";
import {
  fetchGeoapifyJson,
  GEOAPIFY_BASE_URL,
  getGeoapifyApiKey,
} from "@/lib/geoapify";
import { enforceApiProtection } from "@/lib/rateLimit";
import { estimateRoadMetrics, optimizeLocally } from "@/lib/routeFallback";
import type { OriginPoint, RouteStop } from "@/types/route";

interface OptimizeBody {
  origin?: unknown;
  returnToOrigin?: unknown;
  returnDestination?: unknown;
  stops?: unknown;
}

interface RoutePlannerAction {
  type?: string;
  job_index?: number;
  job_id?: string;
}

interface RoutePlannerFeature {
  properties?: {
    distance?: number;
    time?: number;
    actions?: RoutePlannerAction[];
  };
}

interface RoutePlannerResponse {
  features?: RoutePlannerFeature[];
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

  // Para 1 parada não há necessidade de gastar créditos na API Route Planner
  if (stops.length === 1) {
    const metrics = estimateRoadMetrics(
      origin,
      stops,
      returnToOrigin,
      returnDestination
    );
    return NextResponse.json({
      orderedStops: [{ ...stops[0], sequenceNumber: 1 }],
      totalDistanceKm: metrics.totalDistanceKm,
      totalTimeMin: metrics.totalTimeMin,
      usedFallback: false,
    });
  }

  const apiKey = getGeoapifyApiKey();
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
        orderedStops.push({
          ...matchedStop,
          sequenceNumber: orderedStops.length + 1,
        });
      }
    }

    if (orderedStops.length !== stops.length) {
      return NextResponse.json(
        optimizeLocally(origin, stops, returnToOrigin, returnDestination)
      );
    }

    const fallbackMetrics = estimateRoadMetrics(
      origin,
      orderedStops,
      returnToOrigin,
      returnDestination
    );

    const totalDistanceKm =
      typeof featureProps?.distance === "number" &&
      Number.isFinite(featureProps.distance) &&
      featureProps.distance > 0
        ? Math.max(0.1, Math.round((featureProps.distance / 1000) * 10) / 10)
        : fallbackMetrics.totalDistanceKm;

    const totalTimeMin =
      typeof featureProps?.time === "number" &&
      Number.isFinite(featureProps.time) &&
      featureProps.time > 0
        ? Math.max(1, Math.round(featureProps.time / 60))
        : fallbackMetrics.totalTimeMin;

    return NextResponse.json({
      orderedStops,
      totalDistanceKm,
      totalTimeMin,
      usedFallback: false,
    });
  } catch {
    return NextResponse.json(
      optimizeLocally(origin, stops, returnToOrigin, returnDestination)
    );
  }
}
