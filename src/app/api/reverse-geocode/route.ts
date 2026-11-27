import { NextRequest, NextResponse } from "next/server";
import { formatGeoapifyItem } from "@/lib/addressUtils";
import {
  fetchGeoapifyJson,
  GEOAPIFY_BASE_URL,
  getGeoapifyApiKey,
} from "@/lib/geoapify";
import { enforceApiProtection } from "@/lib/rateLimit";

interface GeoapifyReversePayload {
  results?: Record<string, unknown>[];
  features?: Record<string, unknown>[];
}

function parseRequiredCoord(
  value: string | null,
  min: number,
  max: number
): number | null {
  if (value === null || value.trim() === "") return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) {
    return null;
  }
  return parsed;
}

export async function GET(request: NextRequest) {
  const blocked = enforceApiProtection(request, "reverse-geocode", 20);
  if (blocked) return blocked;

  const { searchParams } = new URL(request.url);
  const lat = parseRequiredCoord(searchParams.get("lat"), -90, 90);
  const lon = parseRequiredCoord(searchParams.get("lon"), -180, 180);

  if (lat === null || lon === null) {
    return NextResponse.json(
      { error: "Coordenadas de GPS inválidas. Tente buscar novamente." },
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

  const params = new URLSearchParams({
    lat: String(lat),
    lon: String(lon),
    lang: "pt",
    limit: "1",
    format: "json",
    apiKey,
  });

  try {
    const data = await fetchGeoapifyJson<GeoapifyReversePayload>(
      `${GEOAPIFY_BASE_URL}/geocode/reverse?${params.toString()}`,
      undefined,
      8000
    );

    const rawList = Array.isArray(data.results)
      ? data.results
      : Array.isArray(data.features)
      ? data.features
      : [];

    const first = rawList.length > 0 ? formatGeoapifyItem(rawList[0]) : null;
    if (!first) {
      return NextResponse.json(
        {
          error:
            "Não encontramos o nome da rua para este ponto. Você pode digitar o endereço manualmente.",
        },
        { status: 404 }
      );
    }

    return NextResponse.json({
      label: first.label,
      lat,
      lon,
    });
  } catch {
    return NextResponse.json(
      {
        error:
          "Não foi possível converter sua localização agora. Digite seu ponto de saída manualmente.",
      },
      { status: 502 }
    );
  }
}
