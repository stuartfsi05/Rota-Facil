import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  cleanBatchLines,
  formatGeoapifyItem,
  preserveHouseNumber,
} from "@/lib/addressUtils";
import {
  fetchGeoapifyJson,
  GEOAPIFY_BASE_URL,
  getGeoapifyApiKey,
} from "@/lib/geoapify";
import type { GeocodeBatchFoundItem } from "@/types/route";

interface BatchRequestBody {
  lines?: unknown;
  biasLat?: unknown;
  biasLon?: unknown;
}

interface GeoapifySearchPayload {
  results?: Record<string, unknown>[];
  features?: Record<string, unknown>[];
}

const MAX_BATCH_LINES = 50;
const CONCURRENCY_LIMIT = 5;

function isValidCoord(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
}

export async function POST(request: NextRequest) {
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

  const results: Array<{
    foundItem?: GeocodeBatchFoundItem;
    notFoundLine?: string;
  }> = new Array(cleanedLines.length);

  let cursor = 0;

  async function worker() {
    while (true) {
      const idx = cursor;
      cursor += 1;
      if (idx >= cleanedLines.length) break;

      const line = cleanedLines[idx];
      const params = new URLSearchParams({
        text: line,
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
          8000
        );

        const rawList = Array.isArray(payload.results)
          ? payload.results
          : Array.isArray(payload.features)
          ? payload.features
          : [];

        const first =
          rawList.length > 0 ? formatGeoapifyItem(rawList[0]) : null;

        if (!first) {
          results[idx] = { notFoundLine: line };
          continue;
        }

        const formatted = preserveHouseNumber(
          line,
          first.label,
          first.housenumber,
          first.street
        );

        results[idx] = {
          foundItem: {
            id: crypto.randomUUID(),
            rawInput: line,
            formatted,
            lat: first.lat,
            lon: first.lon,
          },
        };
      } catch {
        results[idx] = { notFoundLine: line };
      }
    }
  }

  const workerCount = Math.min(CONCURRENCY_LIMIT, cleanedLines.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  const found: GeocodeBatchFoundItem[] = [];
  const notFound: string[] = [];

  for (const item of results) {
    if (item?.foundItem) {
      found.push(item.foundItem);
    } else if (item?.notFoundLine) {
      notFound.push(item.notFoundLine);
    }
  }

  return NextResponse.json({ found, notFound });
}
