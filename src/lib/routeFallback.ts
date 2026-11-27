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

/**
 * Algoritmo de contingência local (Vizinho Mais Próximo + melhoria 2-opt com Haversine).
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
    };
  }

  const initial = nearestNeighborOrder(origin, stops);
  const improved = twoOptImprove(
    origin,
    initial,
    returnToOrigin,
    returnDestination
  );
  const orderedStops = improved.map((stop, idx) => ({
    ...stop,
    sequenceNumber: idx + 1,
  }));

  const { totalDistanceKm, totalTimeMin } = estimateRoadMetrics(
    origin,
    orderedStops,
    returnToOrigin,
    returnDestination
  );

  return {
    orderedStops,
    totalDistanceKm,
    totalTimeMin,
    usedFallback: true,
  };
}
