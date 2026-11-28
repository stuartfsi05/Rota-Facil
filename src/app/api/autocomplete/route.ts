import { NextRequest, NextResponse } from "next/server";
import {
  extractHouseNumber,
  formatGeoapifyItem,
  hasCityOrUfOrCep,
  inferCityContextFromOrigin,
} from "@/lib/addressUtils";
import {
  fetchGeoapifyJson,
  GEOAPIFY_BASE_URL,
  getGeoapifyApiKey,
} from "@/lib/geoapify";
import { enforceApiProtection } from "@/lib/rateLimit";
import { resolveCepIfPresent } from "@/lib/viacep";
import type { AddressSuggestion } from "@/types/route";

interface GeoapifyAutocompletePayload {
  results?: Record<string, unknown>[];
  features?: Record<string, unknown>[];
}

function parseOptionalCoord(
  value: string | null,
  min: number,
  max: number
): number | null {
  if (!value) return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) {
    return null;
  }
  return parsed;
}

export async function GET(request: NextRequest) {
  const blocked = enforceApiProtection(request, "autocomplete", 60);
  if (blocked) return blocked;

  const { searchParams } = new URL(request.url);
  const text = (searchParams.get("text") ?? "").trim();

  if (text.length < 3) {
    return NextResponse.json(
      {
        error: "Digite pelo menos 3 letras para buscar o endereço.",
        suggestions: [],
      },
      { status: 400 }
    );
  }

  if (text.length > 200) {
    return NextResponse.json(
      {
        error: "O endereço digitado é longo demais.",
        suggestions: [],
      },
      { status: 400 }
    );
  }

  const apiKey = getGeoapifyApiKey();
  if (!apiKey) {
    return NextResponse.json(
      {
        error:
          "A busca de endereços ainda não foi configurada no servidor (GEOAPIFY_API_KEY).",
        suggestions: [],
      },
      { status: 503 }
    );
  }

  const lat = parseOptionalCoord(searchParams.get("lat"), -90, 90);
  const lon = parseOptionalCoord(searchParams.get("lon"), -180, 180);
  const originLabel = (searchParams.get("originLabel") ?? "").trim().slice(0, 200);
  const enrichedText = await resolveCepIfPresent(text);
  const originCity = originLabel ? inferCityContextFromOrigin(originLabel) : null;
  const shouldInjectCity = Boolean(
    originCity &&
      !hasCityOrUfOrCep(enrichedText, originCity) &&
      extractHouseNumber(enrichedText)
  );
  const primaryQueryText = shouldInjectCity
    ? `${enrichedText}, ${originCity}`
    : enrichedText;

  async function queryAutocomplete(queryText: string): Promise<AddressSuggestion[]> {
    const params = new URLSearchParams({
      text: queryText,
      lang: "pt",
      limit: "5",
      filter: "countrycode:br",
      format: "json",
      apiKey: apiKey as string,
    });

    if (lat !== null && lon !== null) {
      params.set("bias", `proximity:${lon},${lat}`);
    }

    const data = await fetchGeoapifyJson<GeoapifyAutocompletePayload>(
      `${GEOAPIFY_BASE_URL}/geocode/autocomplete?${params.toString()}`,
      undefined,
      8000
    );

    const rawList = Array.isArray(data.results)
      ? data.results
      : Array.isArray(data.features)
      ? data.features
      : [];

    return rawList
      .map((item) => formatGeoapifyItem(item))
      .filter((item): item is AddressSuggestion => item !== null);
  }

  try {
    let suggestions = await queryAutocomplete(primaryQueryText);
    if (suggestions.length === 0 && shouldInjectCity) {
      suggestions = await queryAutocomplete(enrichedText);
    }

    return NextResponse.json({ suggestions });
  } catch {
    return NextResponse.json(
      {
        error:
          "Não foi possível buscar sugestões agora. Verifique sua internet e tente novamente.",
        suggestions: [],
      },
      { status: 502 }
    );
  }
}
