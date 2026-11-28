import type {
  Coordinates,
  OptimizeRouteResponse,
  OriginPoint,
  RouteStop,
} from "@/types/route";

const EARTH_RADIUS_KM = 6371;
const URBAN_CIRCUITY_FACTOR = 1.3;
const AVERAGE_CITY_SPEED_KMH = 25;

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/**
 * Calcula a distância em linha reta (em km) entre duas coordenadas usando a fórmula de Haversine.
 */
export function haversineDistanceKm(a: Coordinates, b: Coordinates): number {
  const dLat = toRadians(b.lat - a.lat);
  const dLon = toRadians(b.lon - a.lon);
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);

  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);

  const h =
    sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLon * sinLon;
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));

  return EARTH_RADIUS_KM * c;
}

function calculatePathHaversineKm(
  origin: Coordinates,
  stops: RouteStop[],
  returnToOrigin: boolean,
  returnDestination?: Coordinates
): number {
  if (stops.length === 0) return 0;

  let total = haversineDistanceKm(origin, stops[0]);
  for (let i = 0; i < stops.length - 1; i += 1) {
    total += haversineDistanceKm(stops[i], stops[i + 1]);
  }
  if (returnToOrigin) {
    total += haversineDistanceKm(
      stops[stops.length - 1],
      returnDestination ?? origin
    );
  }
  return total;
}

/**
 * Constrói uma ordem inicial escolhendo sempre a parada ainda não visitada mais próxima.
 */
export function nearestNeighborOrder(
  origin: Coordinates,
  stops: RouteStop[]
): RouteStop[] {
  if (stops.length <= 1) return [...stops];

  const remaining = [...stops];
  const ordered: RouteStop[] = [];
  let current: Coordinates = origin;

  while (remaining.length > 0) {
    let bestIdx = 0;
    let bestDist = Infinity;

    for (let i = 0; i < remaining.length; i += 1) {
      const dist = haversineDistanceKm(current, remaining[i]);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }

    const [chosen] = remaining.splice(bestIdx, 1);
    ordered.push(chosen);
    current = chosen;
  }

  return ordered;
}

/**
 * Refina o roteiro invertendo trechos (2-opt) sempre que isso diminuir a distância total.
 * Suporta tanto caminho aberto (returnToOrigin = false) quanto retorno à origem/destino final.
 */
export function twoOptImprove(
  origin: Coordinates,
  initialOrder: RouteStop[],
  returnToOrigin: boolean,
  returnDestination?: Coordinates
): RouteStop[] {
  const n = initialOrder.length;
  if (n <= 2) return [...initialOrder];

  const route = [...initialOrder];
  const maxPasses = 50;
  let improved = true;
  let pass = 0;
  const endTarget = returnDestination ?? origin;

  while (improved && pass < maxPasses) {
    improved = false;
    pass += 1;

    for (let i = 0; i < n - 1; i += 1) {
      const prevPoint: Coordinates = i === 0 ? origin : route[i - 1];
      const startSeg = route[i];

      for (let k = i + 1; k < n; k += 1) {
        const endSeg = route[k];
        const nextPoint: Coordinates | null =
          k + 1 < n ? route[k + 1] : returnToOrigin ? endTarget : null;

        const currentEdges =
          haversineDistanceKm(prevPoint, startSeg) +
          (nextPoint ? haversineDistanceKm(endSeg, nextPoint) : 0);

        const swappedEdges =
          haversineDistanceKm(prevPoint, endSeg) +
          (nextPoint ? haversineDistanceKm(startSeg, nextPoint) : 0);

        if (swappedEdges + 1e-9 < currentEdges) {
          let left = i;
          let right = k;
          while (left < right) {
            const temp = route[left];
            route[left] = route[right];
            route[right] = temp;
            left += 1;
            right -= 1;
          }
          improved = true;
        }
      }
    }
  }

  return route;
}

/**
 * Estima distância urbana (km) e tempo de condução (minutos) com base na distância de Haversine.
 */
export function estimateRoadMetrics(
  origin: Coordinates,
  orderedStops: RouteStop[],
  returnToOrigin: boolean,
  returnDestination?: Coordinates
): { totalDistanceKm: number; totalTimeMin: number } {
  if (orderedStops.length === 0) {
    return { totalDistanceKm: 0, totalTimeMin: 0 };
  }

  const straightKm = calculatePathHaversineKm(
    origin,
    orderedStops,
    returnToOrigin,
    returnDestination
  );
  const roadKm = Math.max(
    0.1,
    Math.round(straightKm * URBAN_CIRCUITY_FACTOR * 10) / 10
  );
  const timeMin = Math.max(
    1,
    Math.round((roadKm / AVERAGE_CITY_SPEED_KMH) * 60)
  );

  return {
    totalDistanceKm: roadKm,
    totalTimeMin: timeMin,
  };
}

function buildEstimatedLeg(from: Coordinates, to: Coordinates): {
  legDistanceKm: number;
  legDurationMin: number;
} {
  const straight = haversineDistanceKm(from, to);
  if (straight < 0.02) {
    return { legDistanceKm: 0, legDurationMin: 0 };
  }
  const legDistanceKm = Math.max(
    0.1,
    Math.round(straight * URBAN_CIRCUITY_FACTOR * 10) / 10
  );
  const legDurationMin = Math.max(
    1,
    Math.round((legDistanceKm / AVERAGE_CITY_SPEED_KMH) * 60)
  );
  return { legDistanceKm, legDurationMin };
}

/**
 * Calcula métricas estimadas por trecho e totais preservando a sequência informada.
 */
export function attachEstimatedLegs(
  origin: Coordinates,
  orderedStops: RouteStop[],
  returnToOrigin: boolean,
  returnDestination?: Coordinates
): {
  orderedStops: RouteStop[];
  totalDistanceKm: number;
  totalTimeMin: number;
  returnLegDistanceKm?: number;
  returnLegDurationMin?: number;
} {
  const enriched = orderedStops.map((stop, idx) => {
    const prev: Coordinates = idx === 0 ? origin : orderedStops[idx - 1];
    const leg = buildEstimatedLeg(prev, stop);
    return {
      ...stop,
      sequenceNumber: idx + 1,
      legDistanceKm: leg.legDistanceKm,
      legDurationMin: leg.legDurationMin,
    };
  });

  const { totalDistanceKm, totalTimeMin } = estimateRoadMetrics(
    origin,
    enriched,
    returnToOrigin,
    returnDestination
  );

  let returnLegDistanceKm: number | undefined;
  let returnLegDurationMin: number | undefined;
  if (returnToOrigin && enriched.length > 0) {
    const backLeg = buildEstimatedLeg(
      enriched[enriched.length - 1],
      returnDestination ?? origin
    );
    returnLegDistanceKm = backLeg.legDistanceKm;
    returnLegDurationMin = backLeg.legDurationMin;
  }

  return {
    orderedStops: enriched,
    totalDistanceKm,
    totalTimeMin,
    ...(returnToOrigin ? { returnLegDistanceKm, returnLegDurationMin } : {}),
  };
}

/**
 * Constrói uma ordem inicial usando Farthest-Insertion (mais robusta para rotas abertas).
 */
export function farthestInsertionOrder(
  origin: Coordinates,
  stops: RouteStop[],
  returnToOrigin: boolean,
  returnDestination?: Coordinates
): RouteStop[] {
  if (stops.length <= 2) return nearestNeighborOrder(origin, stops);

  const remaining = [...stops];
  let farthestIdx = 0;
  let farthestDist = -1;
  for (let i = 0; i < remaining.length; i += 1) {
    const d = haversineDistanceKm(origin, remaining[i]);
    if (d > farthestDist) {
      farthestDist = d;
      farthestIdx = i;
    }
  }

  const [seed] = remaining.splice(farthestIdx, 1);
  const tour: RouteStop[] = [seed];

  while (remaining.length > 0) {
    let pickIdx = 0;
    let maxMinDist = -1;
    for (let i = 0; i < remaining.length; i += 1) {
      let minDist = haversineDistanceKm(origin, remaining[i]);
      for (const visited of tour) {
        const d = haversineDistanceKm(visited, remaining[i]);
        if (d < minDist) minDist = d;
      }
      if (minDist > maxMinDist) {
        maxMinDist = minDist;
        pickIdx = i;
      }
    }

    const [candidate] = remaining.splice(pickIdx, 1);
    let bestPos = tour.length;
    let bestPathCost = Infinity;

    for (let pos = 0; pos <= tour.length; pos += 1) {
      const trial = [...tour];
      trial.splice(pos, 0, candidate);
      const cost = calculatePathHaversineKm(
        origin,
        trial,
        returnToOrigin,
        returnDestination
      );
      if (cost < bestPathCost) {
        bestPathCost = cost;
        bestPos = pos;
      }
    }

    tour.splice(bestPos, 0, candidate);
  }

  return tour;
}

/**
 * Refina o roteiro via Or-opt (realocando blocos de 1 e 2 entregas para posições melhores).
 */
export function orOptImprove(
  origin: Coordinates,
  initialOrder: RouteStop[],
  returnToOrigin: boolean,
  returnDestination?: Coordinates
): RouteStop[] {
  const n = initialOrder.length;
  if (n <= 3) return [...initialOrder];

  let route = [...initialOrder];
  let bestCost = calculatePathHaversineKm(
    origin,
    route,
    returnToOrigin,
    returnDestination
  );
  let improved = true;
  let pass = 0;

  while (improved && pass < 30) {
    improved = false;
    pass += 1;

    for (const segLen of [1, 2]) {
      if (segLen >= route.length) continue;

      for (let i = 0; i <= route.length - segLen; i += 1) {
        const segment = route.slice(i, i + segLen);
        const remainder = [
          ...route.slice(0, i),
          ...route.slice(i + segLen),
        ];

        for (let pos = 0; pos <= remainder.length; pos += 1) {
          if (pos === i) continue;
          const candidate = [
            ...remainder.slice(0, pos),
            ...segment,
            ...remainder.slice(pos),
          ];
          const cost = calculatePathHaversineKm(
            origin,
            candidate,
            returnToOrigin,
            returnDestination
          );
          if (cost + 1e-9 < bestCost) {
            route = candidate;
            bestCost = cost;
            improved = true;
            break;
          }
        }
        if (improved) break;
      }
      if (improved) break;
    }
  }

  return route;
}

function greedyFromSeed(seed: RouteStop, allStops: RouteStop[]): RouteStop[] {
  const remaining = allStops.filter((s) => s.id !== seed.id);
  const ordered = [seed];
  let current: Coordinates = seed;

  while (remaining.length > 0) {
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < remaining.length; i += 1) {
      const dist = haversineDistanceKm(current, remaining[i]);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
    const [chosen] = remaining.splice(bestIdx, 1);
    ordered.push(chosen);
    current = chosen;
  }

  return ordered;
}

/**
 * Algoritmo de contingência local (Multi-Start + Farthest-Insertion + 2-opt + Or-opt com Haversine).
 */
export function optimizeLocally(
  origin: OriginPoint,
  stops: RouteStop[],
  returnToOrigin: boolean,
  returnDestination?: OriginPoint
): OptimizeRouteResponse {
  if (stops.length === 0) {
    return {
      orderedStops: [],
      totalDistanceKm: 0,
      totalTimeMin: 0,
      usedFallback: true,
      optimizationSource: "local",
    };
  }

  const candidates: RouteStop[][] = [
    nearestNeighborOrder(origin, stops),
    farthestInsertionOrder(origin, stops, returnToOrigin, returnDestination),
  ];

  if (stops.length >= 4) {
    const nearestSeeds = [...stops]
      .sort(
        (a, b) => haversineDistanceKm(origin, a) - haversineDistanceKm(origin, b)
      )
      .slice(0, 4);
    for (const seed of nearestSeeds) {
      candidates.push(greedyFromSeed(seed, stops));
    }
  }

  let bestTour = candidates[0];
  let bestCost = Infinity;

  for (const candidate of candidates) {
    const afterTwoOpt = twoOptImprove(
      origin,
      candidate,
      returnToOrigin,
      returnDestination
    );
    const refined = orOptImprove(
      origin,
      afterTwoOpt,
      returnToOrigin,
      returnDestination
    );
    const cost = calculatePathHaversineKm(
      origin,
      refined,
      returnToOrigin,
      returnDestination
    );
    if (cost + 1e-9 < bestCost) {
      bestCost = cost;
      bestTour = refined;
    }
  }

  const result = attachEstimatedLegs(
    origin,
    bestTour,
    returnToOrigin,
    returnDestination
  );

  return {
    ...result,
    usedFallback: true,
    optimizationSource: "local",
  };
}
