import { describe, expect, it } from "vitest";
import {
  attachEstimatedLegs,
  farthestInsertionOrder,
  haversineDistanceKm,
  nearestNeighborOrder,
  optimizeLocally,
  orOptImprove,
  twoOptImprove,
} from "@/lib/routeFallback";
import type { OriginPoint, RouteStop } from "@/types/route";

const origin: OriginPoint = {
  lat: -22.9056,
  lon: -47.0608,
  label: "Centro, Campinas - SP",
};

function makeStop(id: string, lat: number, lon: number): RouteStop {
  return {
    id,
    rawInput: `Rua ${id}, 100`,
    formatted: `Rua ${id}, 100 - Campinas - SP`,
    lat,
    lon,
  };
}

describe("routeFallback", () => {
  it("calcula distância de Haversine coerente entre dois pontos", () => {
    const campinas = { lat: -22.9056, lon: -47.0608 };
    const saoPaulo = { lat: -23.5505, lon: -46.6333 };
    const dist = haversineDistanceKm(campinas, saoPaulo);

    expect(dist).toBeGreaterThan(80);
    expect(dist).toBeLessThan(100);
    expect(haversineDistanceKm(campinas, campinas)).toBe(0);
  });

  it("trata lista vazia e parada única corretamente", () => {
    const emptyRes = optimizeLocally(origin, [], false);
    expect(emptyRes.orderedStops).toEqual([]);
    expect(emptyRes.totalDistanceKm).toBe(0);
    expect(emptyRes.usedFallback).toBe(true);

    const single = makeStop("unica", -22.91, -47.06);
    const singleRes = optimizeLocally(origin, [single], false);
    expect(singleRes.orderedStops).toHaveLength(1);
    expect(singleRes.orderedStops[0].sequenceNumber).toBe(1);
    expect(singleRes.totalDistanceKm).toBeGreaterThan(0);
    expect(singleRes.totalTimeMin).toBeGreaterThanOrEqual(1);
    expect(singleRes.usedFallback).toBe(true);
  });

  it("ordena paradas embaralhadas em sequência lógica crescente por proximidade", () => {
    const scrambled: RouteStop[] = [
      makeStop("longe", -22.95, -47.12),
      makeStop("perto", -22.908, -47.062),
      makeStop("meio", -22.925, -47.085),
    ];

    const res = optimizeLocally(origin, scrambled, false);
    expect(res.orderedStops.map((s) => s.id)).toEqual([
      "perto",
      "meio",
      "longe",
    ]);
    expect(res.orderedStops.map((s) => s.sequenceNumber)).toEqual([1, 2, 3]);
    expect(res.usedFallback).toBe(true);

    const resWithReturn = optimizeLocally(origin, scrambled, true);
    expect(resWithReturn.totalDistanceKm).toBeGreaterThan(res.totalDistanceKm);
  });

  it("melhora rota cruzada via 2-opt tanto com retorno desligado quanto ligado", () => {
    const pathDistance = (list: RouteStop[], returnToOrigin: boolean) => {
      let total = haversineDistanceKm(origin, list[0]);
      for (let i = 0; i < list.length - 1; i += 1) {
        total += haversineDistanceKm(list[i], list[i + 1]);
      }
      if (returnToOrigin) {
        total += haversineDistanceKm(list[list.length - 1], origin);
      }
      return total;
    };

    // 4 pontos formando um cruzamento em X quando visitados em [A, D, B, C]
    const stopA = makeStop("A", -22.9, -47.05);
    const stopB = makeStop("B", -22.9, -47.0);
    const stopC = makeStop("C", -22.94, -47.05);
    const stopD = makeStop("D", -22.94, -47.0);

    const crossed = [stopA, stopD, stopB, stopC];
    const improvedOpen = twoOptImprove(origin, crossed, false);
    const improvedClosed = twoOptImprove(origin, crossed, true);

    expect(improvedOpen).toHaveLength(4);
    expect(improvedClosed).toHaveLength(4);
    expect(pathDistance(improvedOpen, false)).toBeLessThan(
      pathDistance(crossed, false)
    );
    expect(pathDistance(improvedClosed, true)).toBeLessThan(
      pathDistance(crossed, true)
    );

    const nn = nearestNeighborOrder(origin, crossed);
    expect(nn).toHaveLength(4);

    const scrambledOrder = nearestNeighborOrder(origin, [
      makeStop("longe", -22.95, -47.12),
      makeStop("perto", -22.908, -47.062),
      makeStop("meio", -22.925, -47.085),
    ]);
    expect(scrambledOrder.map((s) => s.id)).toEqual(["perto", "meio", "longe"]);
  });

  it("suporta returnDestination separado da origem atual ao recalcular no meio da rota", () => {
    const streetGps: OriginPoint = {
      lat: -22.94,
      lon: -47.11,
      label: "Na rua",
    };
    const homeDepot: OriginPoint = {
      lat: -22.9056,
      lon: -47.0608,
      label: "Depósito",
    };

    const stops = [
      makeStop("A", -22.935, -47.1),
      makeStop("B", -22.91, -47.065),
    ];

    const openRes = optimizeLocally(streetGps, stops, false, homeDepot);
    const closedRes = optimizeLocally(streetGps, stops, true, homeDepot);

    expect(closedRes.totalDistanceKm).toBeGreaterThan(openRes.totalDistanceKm);
    expect(openRes.optimizationSource).toBe("local");
    expect(openRes.orderedStops[0].legDistanceKm).toBeGreaterThan(0);
    expect(openRes.orderedStops[0].legDurationMin).toBeGreaterThanOrEqual(1);
    expect(closedRes.returnLegDistanceKm).toBeGreaterThan(0);
  });

  it("anexa métricas por trecho e aplica Or-opt / Farthest-Insertion preservando consistência", () => {
    const manualList = [
      makeStop("longe", -22.95, -47.12),
      makeStop("perto", -22.908, -47.062),
      makeStop("meio", -22.925, -47.085),
    ];
    const enriched = attachEstimatedLegs(origin, manualList, true);
    expect(enriched.orderedStops.map((s) => s.id)).toEqual([
      "longe",
      "perto",
      "meio",
    ]);
    expect(enriched.orderedStops.every((s) => (s.legDistanceKm ?? 0) > 0)).toBe(
      true
    );
    expect(enriched.returnLegDistanceKm).toBeGreaterThan(0);

    const farthest = farthestInsertionOrder(origin, manualList, false);
    expect(farthest).toHaveLength(3);

    const refined = orOptImprove(origin, manualList, false);
    expect(refined).toHaveLength(3);
  });
});
