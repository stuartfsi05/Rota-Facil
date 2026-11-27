import type { OriginPoint, RouteStop, RouteSummary } from "@/types/route";

export interface SharedRoutePayload {
  origin: OriginPoint;
  returnToOrigin: boolean;
  stops: RouteStop[];
  routeSummary: RouteSummary;
}

interface CompactShareV1 {
  v: 1;
  o: [number, number, string];
  r: 0 | 1;
  m: [number, number, 0 | 1];
  s: Array<[number, number, string, string, string?]>;
}

const HASH_PREFIX = "#rota=";
const MAX_SHARED_STOPS = 100;

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(token: string): Uint8Array | null {
  try {
    const padded = token.replace(/-/g, "+").replace(/_/g, "/");
    const padLen = (4 - (padded.length % 4)) % 4;
    const binary = atob(padded + "=".repeat(padLen));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

function isValidCoord(lat: unknown, lon: unknown): boolean {
  return (
    typeof lat === "number" &&
    Number.isFinite(lat) &&
    lat >= -90 &&
    lat <= 90 &&
    typeof lon === "number" &&
    Number.isFinite(lon) &&
    lon >= -180 &&
    lon <= 180
  );
}

function clampString(value: unknown, maxLen = 240): string {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLen);
}

/**
 * Codifica uma rota pronta em token compacto para compartilhar via URL (#rota=...)
 * sem precisar de banco de dados nem login.
 */
export function encodeShareableRoute(
  origin: OriginPoint,
  stops: RouteStop[],
  returnToOrigin: boolean,
  routeSummary: RouteSummary
): string {
  const pendingOrAll = stops.filter((s) => !s.completed);
  const targetStops = (pendingOrAll.length > 0 ? pendingOrAll : stops).slice(
    0,
    MAX_SHARED_STOPS
  );

  const compact: CompactShareV1 = {
    v: 1,
    o: [
      Number(origin.lat.toFixed(6)),
      Number(origin.lon.toFixed(6)),
      clampString(origin.label, 180),
    ],
    r: returnToOrigin ? 1 : 0,
    m: [
      Number(routeSummary.totalDistanceKm.toFixed(1)),
      Math.max(1, Math.round(routeSummary.totalTimeMin)),
      routeSummary.usedFallback ? 1 : 0,
    ],
    s: targetStops.map((stop) => {
      const tuple: [number, number, string, string, string?] = [
        Number(stop.lat.toFixed(6)),
        Number(stop.lon.toFixed(6)),
        clampString(stop.formatted, 200),
        clampString(stop.rawInput, 200),
      ];
      const note = clampString(stop.note, 140);
      if (note) {
        tuple.push(note);
      }
      return tuple;
    }),
  };

  const json = JSON.stringify(compact);
  const bytes = new TextEncoder().encode(json);
  return toBase64Url(bytes);
}

/**
 * Decodifica e valida estritamente o token de rota compartilhada (#rota=...).
 */
export function decodeShareableRoute(
  hashOrToken: string
): SharedRoutePayload | null {
  if (!hashOrToken || typeof hashOrToken !== "string") return null;

  let token = hashOrToken.trim();
  if (token.startsWith(HASH_PREFIX)) {
    token = token.slice(HASH_PREFIX.length);
  } else if (token.includes(HASH_PREFIX)) {
    token = token.split(HASH_PREFIX)[1] ?? "";
  }

  if (!token || token.length > 24000) return null;

  const bytes = fromBase64Url(token);
  if (!bytes) return null;

  try {
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json) as Partial<CompactShareV1>;

    if (
      parsed.v !== 1 ||
      !Array.isArray(parsed.o) ||
      parsed.o.length < 3 ||
      !isValidCoord(parsed.o[0], parsed.o[1]) ||
      !Array.isArray(parsed.m) ||
      parsed.m.length < 3 ||
      !Array.isArray(parsed.s) ||
      parsed.s.length === 0 ||
      parsed.s.length > MAX_SHARED_STOPS
    ) {
      return null;
    }

    const originLabel = clampString(parsed.o[2], 180) || "Ponto de saída";
    const origin: OriginPoint = {
      lat: parsed.o[0],
      lon: parsed.o[1],
      label: originLabel,
    };

    const stops: RouteStop[] = [];
    for (let i = 0; i < parsed.s.length; i += 1) {
      const tuple = parsed.s[i];
      if (!Array.isArray(tuple) || tuple.length < 3) return null;
      if (!isValidCoord(tuple[0], tuple[1])) return null;
      const formatted = clampString(tuple[2], 200);
      if (!formatted) return null;
      const rawInput = clampString(tuple[3], 200) || formatted;
      const note = clampString(tuple[4], 140) || undefined;

      stops.push({
        id: `shared-${i + 1}-${Math.abs(Math.round(tuple[0] * 10000))}`,
        lat: tuple[0],
        lon: tuple[1],
        formatted,
        rawInput,
        note,
        completed: false,
        sequenceNumber: i + 1,
      });
    }

    const totalDistanceKm =
      typeof parsed.m[0] === "number" &&
      Number.isFinite(parsed.m[0]) &&
      parsed.m[0] >= 0
        ? parsed.m[0]
        : 0;
    const totalTimeMin =
      typeof parsed.m[1] === "number" &&
      Number.isFinite(parsed.m[1]) &&
      parsed.m[1] >= 0
        ? parsed.m[1]
        : 1;

    return {
      origin,
      returnToOrigin: parsed.r === 1,
      stops,
      routeSummary: {
        totalDistanceKm,
        totalTimeMin,
        usedFallback: parsed.m[2] === 1,
      },
    };
  } catch {
    return null;
  }
}

export function buildWhatsAppRouteMessage(
  origin: OriginPoint,
  stops: RouteStop[],
  summary: RouteSummary,
  shareUrl: string
): string {
  const pendingStops = stops.filter((s) => !s.completed);
  const list = pendingStops.length > 0 ? pendingStops : stops;
  const distText = summary.totalDistanceKm.toLocaleString("pt-BR", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });

  const lines = [
    `*Rota Fácil — ${list.length} ${list.length === 1 ? "entrega" : "entregas"}* (${distText} km • ~${summary.totalTimeMin} min)`,
    `Saída: ${origin.label}`,
    "",
    ...list.map((stop, idx) => {
      const obs = stop.note?.trim() ? ` (${stop.note.trim()})` : "";
      return `${idx + 1}. ${stop.formatted}${obs}`;
    }),
    "",
    "Abrir roteiro pronto no celular:",
    shareUrl,
  ];

  return lines.join("\n");
}
