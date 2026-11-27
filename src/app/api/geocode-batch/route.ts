import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  cleanBatchLines,
  extractHouseNumber,
  formatGeoapifyItem,
  inferCityContextFromOrigin,
  preserveHouseNumber,
  splitAddressAndNote,
} from "@/lib/addressUtils";
import {
  fetchGeoapifyJson,
  GEOAPIFY_BASE_URL,
  getGeoapifyApiKey,
} from "@/lib/geoapify";
import { enforceApiProtection } from "@/lib/rateLimit";
import { haversineDistanceKm } from "@/lib/routeFallback";
import { resolveCepIfPresent } from "@/lib/viacep";
import type { GeocodeBatchFarItem, GeocodeBatchFoundItem } from "@/types/route";

interface BatchRequestBody {
  lines?: unknown;
  biasLat?: unknown;
  biasLon?: unknown;
  originLabel?: unknown;
}

interface GeoapifySearchPayload {
  results?: Record<string, unknown>[];
  features?: Record<string, unknown>[];
}

const MAX_BATCH_LINES = 50;
const CONCURRENCY_LIMIT = 5;
const MAX_LOCAL_DISTANCE_KM = 80;

function isValidCoord(
  value: unknown,
  min: number,
  max: number
): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= min &&
    value <= max
  );
}

function hasCityOrUfOrCep(address: string, originCity: string | null): boolean {
  if (/\b\d{5}-?\d{3}\b/.test(address)) return true;
  if (
    /[-,]\s*(?:AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)\b/i.test(
      address
    )
  ) {
    return true;
  }
  if (!originCity) return true;
  const cityOnly = originCity.split("-")[0]?.trim().toLowerCase();
  if (!cityOnly) return true;
  return address
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .includes(
      cityOnly
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
    );
}

export async function POST(request: NextRequest) {
  const blocked = enforceApiProtection(request, "geocode-batch", 20);
  if (blocked) return blocked;

  let body: BatchRequestBody;
  try {
    body = (await request.json()) as BatchRequestBody;
  } catch {
    return NextResponse.json(
      { error: "Não conseguimos ler os endereços enviados. Tente novamente." },
      { status: 400 }
    );
  }

  if (!Array.isArray(body.lines)) {
    return NextResponse.json(
      { error: "Envie uma lista com um endereço por linha." },
      { status: 400 }
    );
  }

  const rawStrings = body.lines.filter(
    (item): item is string => typeof item === "string"
  );
  const cleanedLines = cleanBatchLines(rawStrings);

  if (cleanedLines.length === 0) {
    return NextResponse.json(
      {
        error:
          "Nenhum endereço válido encontrado. Cole pelo menos uma rua com nome ou número.",
      },
      { status: 400 }
    );
  }

  if (cleanedLines.length > MAX_BATCH_LINES) {
    return NextResponse.json(
      {
        error: `Cole no máximo ${MAX_BATCH_LINES} endereços por vez. Agora existem ${cleanedLines.length} linhas.`,
      },
      { status: 400 }
    );
  }

  const apiKey = getGeoapifyApiKey();
  if (!apiKey) {
    return NextResponse.json(
      {
        error:
          "A chave da Geoapify (GEOAPIFY_API_KEY) não está configurada no servidor.",
      },
      { status: 503 }
    );
  }

  const hasBias =
    isValidCoord(body.biasLat, -90, 90) && isValidCoord(body.biasLon, -180, 180);
  const originCity =
    typeof body.originLabel === "string"
      ? inferCityContextFromOrigin(body.originLabel)
      : null;

  const results: Array<{
    foundItem?: GeocodeBatchFoundItem;
    farItem?: GeocodeBatchFarItem;
    notFoundLine?: string;
  }> = new Array(cleanedLines.length);

  let cursor = 0;

  async function worker() {
    while (true) {
      const idx = cursor;
      cursor += 1;
      if (idx >= cleanedLines.length) break;

      const rawLine = cleanedLines[idx];
      const { cleanAddress, extractedNote } = splitAddressAndNote(rawLine);
      const cepResolved = await resolveCepIfPresent(cleanAddress);
      const searchText =
        originCity && !hasCityOrUfOrCep(cepResolved, originCity)
          ? `${cepResolved}, ${originCity}`
          : cepResolved;

      const params = new URLSearchParams({
        text: searchText,
        filter: "countrycode:br",
        lang: "pt",
        limit: "1",
        format: "json",
        apiKey: apiKey as string,
      });

      if (hasBias) {
        params.set("bias", `proximity:${body.biasLon},${body.biasLat}`);
      }

      try {
        const payload = await fetchGeoapifyJson<GeoapifySearchPayload>(
          `${GEOAPIFY_BASE_URL}/geocode/search?${params.toString()}`,
          undefined,
          4500
        );

        const rawList = Array.isArray(payload.results)
          ? payload.results
          : Array.isArray(payload.features)
          ? payload.features
          : [];

        const first =
          rawList.length > 0 ? formatGeoapifyItem(rawList[0]) : null;

        if (!first) {
          results[idx] = { notFoundLine: rawLine };
          continue;
        }

        const formatted = preserveHouseNumber(
          cleanAddress,
          first.label,
          first.housenumber,
          first.street
        );
        const userHadNumber = Boolean(
          extractHouseNumber(cleanAddress, first.street)
        );
        const approximatePosition = userHadNumber && !first.housenumber;

        const baseItem: GeocodeBatchFoundItem = {
          id: crypto.randomUUID(),
          rawInput: cleanAddress,
          formatted,
          lat: first.lat,
          lon: first.lon,
          ...(extractedNote ? { note: extractedNote } : {}),
          ...(approximatePosition ? { approximatePosition: true } : {}),
        };

        if (hasBias) {
          const distKm =
            Math.round(
              haversineDistanceKm(
                { lat: body.biasLat as number, lon: body.biasLon as number },
                { lat: first.lat, lon: first.lon }
              ) * 10
            ) / 10;

          if (distKm > MAX_LOCAL_DISTANCE_KM) {
            results[idx] = {
              farItem: {
                ...baseItem,
                distanceKm: distKm,
              },
            };
            continue;
          }
        }

        results[idx] = { foundItem: baseItem };
      } catch {
        results[idx] = { notFoundLine: rawLine };
      }
    }
  }

  const workerCount = Math.min(CONCURRENCY_LIMIT, cleanedLines.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  const found: GeocodeBatchFoundItem[] = [];
  const farAway: GeocodeBatchFarItem[] = [];
  const notFound: string[] = [];

  for (const item of results) {
    if (item?.foundItem) {
      found.push(item.foundItem);
    } else if (item?.farItem) {
      farAway.push(item.farItem);
    } else if (item?.notFoundLine) {
      notFound.push(item.notFoundLine);
    }
  }

  return NextResponse.json({ found, farAway, notFound });
}
