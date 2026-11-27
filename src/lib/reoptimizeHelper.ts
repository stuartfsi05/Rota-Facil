"use client";

import type { OriginPoint, RouteStop } from "@/types/route";

/**
 * Quando o entregador já concluiu ao menos 1 entrega e recalcula a rota no meio do dia,
 * usa o GPS atual (ou a última entrega concluída como fallback) como novo ponto de partida,
 * preservando `origin` como destino final caso `returnToOrigin` esteja ativo.
 */
export async function resolveEffectiveStartPoint(
  origin: OriginPoint,
  stops: RouteStop[]
): Promise<{ startPoint: OriginPoint; returnDestination: OriginPoint }> {
  const completedStops = stops.filter((s) => s.completed);
  if (completedStops.length === 0) {
    return { startPoint: origin, returnDestination: origin };
  }

  if (typeof navigator !== "undefined" && "geolocation" in navigator) {
    try {
      const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          timeout: 3000,
          maximumAge: 30000,
        });
      });

      return {
        startPoint: {
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
          label: "Posição atual na rua (GPS)",
        },
        returnDestination: origin,
      };
    } catch {
      // Cai para a última entrega concluída se o GPS não responder rápido
    }
  }

  const latestCompleted = [...completedStops].sort(
    (a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0)
  )[0];

  if (latestCompleted) {
    return {
      startPoint: {
        lat: latestCompleted.lat,
        lon: latestCompleted.lon,
        label: latestCompleted.formatted,
      },
      returnDestination: origin,
    };
  }

  return { startPoint: origin, returnDestination: origin };
}
