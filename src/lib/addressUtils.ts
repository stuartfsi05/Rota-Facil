import type {
  AddressSuggestion,
  GpsApp,
  OriginPoint,
  RouteStop,
} from "@/types/route";

function asString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function asFiniteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeForMatch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const BRAZIL_STATE_TO_UF: Record<string, string> = {
  acre: "AC",
  alagoas: "AL",
  amapa: "AP",
  amazonas: "AM",
  bahia: "BA",
  ceara: "CE",
  "distrito federal": "DF",
  "espirito santo": "ES",
  goias: "GO",
  maranhao: "MA",
  "mato grosso": "MT",
  "mato grosso do sul": "MS",
  "minas gerais": "MG",
  para: "PA",
  paraiba: "PB",
  parana: "PR",
  pernambuco: "PE",
  piaui: "PI",
  "rio de janeiro": "RJ",
  "rio grande do norte": "RN",
  "rio grande do sul": "RS",
  rondonia: "RO",
  roraima: "RR",
  "santa catarina": "SC",
  "sao paulo": "SP",
  sergipe: "SE",
  tocantins: "TO",
};

function resolveBrazilianUf(stateCodeRaw: string, stateRaw: string): string {
  const code = stateCodeRaw.trim();
  if (/^[a-zA-Z]{2}$/.test(code)) {
    return code.toUpperCase();
  }
  const normalized = normalizeForMatch(stateRaw || code)
    .replace(/^(?:estado\s+d[eo]\s+|state\s+of\s+)/i, "")
    .trim();
  return BRAZIL_STATE_TO_UF[normalized] ?? "";
}

function dedupeAdjacentCommaParts(raw: string): string {
  const parts = raw
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  const kept: string[] = [];
  for (const part of parts) {
    const prev = kept[kept.length - 1];
    if (prev && normalizeForMatch(prev) === normalizeForMatch(part)) {
      continue;
    }
    kept.push(part);
  }
  return kept.join(", ");
}

/**
 * Formata um resultado bruto da Geoapify (JSON ou GeoJSON Feature) em um objeto padronizado.
 */
export function formatGeoapifyItem(
  rawItem: Record<string, unknown>
): AddressSuggestion | null {
  const props =
    rawItem.properties && typeof rawItem.properties === "object"
      ? (rawItem.properties as Record<string, unknown>)
      : rawItem;

  const geometry =
    rawItem.geometry && typeof rawItem.geometry === "object"
      ? (rawItem.geometry as Record<string, unknown>)
      : null;

  const coords = Array.isArray(geometry?.coordinates)
    ? geometry.coordinates
    : null;

  const lat =
    asFiniteNumber(props.lat) ??
    (coords && coords.length >= 2 ? asFiniteNumber(coords[1]) : null);
  const lon =
    asFiniteNumber(props.lon) ??
    (coords && coords.length >= 2 ? asFiniteNumber(coords[0]) : null);

  if (lat === null || lon === null) {
    return null;
  }

  const street = asString(props.street) || asString(props.name);
  const housenumber = asString(props.housenumber);
  const suburb =
    asString(props.suburb) ||
    asString(props.district) ||
    asString(props.neighbourhood) ||
    asString(props.quarter);
  const city =
    asString(props.city) ||
    asString(props.town) ||
    asString(props.municipality) ||
    asString(props.village) ||
    asString(props.county);
  const uf = resolveBrazilianUf(
    asString(props.state_code),
    asString(props.state)
  );
  const formattedRaw = dedupeAdjacentCommaParts(
    asString(props.formatted).replace(/,\s*Brasil$/i, "")
  );

  let streetPart =
    street && housenumber
      ? `${street}, ${housenumber}`
      : street || asString(props.address_line1);

  const normCity = normalizeForMatch(city);
  const cleanSuburb =
    suburb && normalizeForMatch(suburb) !== normCity ? suburb : "";

  if (
    streetPart &&
    ((normCity && normalizeForMatch(streetPart) === normCity) ||
      (cleanSuburb &&
        normalizeForMatch(streetPart) === normalizeForMatch(cleanSuburb)))
  ) {
    streetPart = "";
  }

  const cityWithState = city && uf ? `${city} - ${uf}` : city;
  const locationPart = [cleanSuburb, cityWithState].filter(Boolean).join(", ");

  let label = formattedRaw;
  if (streetPart && locationPart) {
    label = `${streetPart} - ${locationPart}`;
  } else if (streetPart) {
    label = streetPart;
  } else if (locationPart) {
    label = locationPart;
  }

  if (!label) {
    label = `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
  }

  const id =
    asString(props.place_id) ||
    `${lat.toFixed(6)},${lon.toFixed(6)}:${label.slice(0, 40)}`;

  return {
    id,
    label,
    street,
    housenumber,
    suburb: cleanSuburb,
    city,
    lat,
    lon,
  };
}

/**
 * Extrai o número da casa/prédio digitado pelo usuário, evitando confundir
 * CEPs ou números que fazem parte do próprio nome da rua (ex.: "Rua 7 de Setembro").
 */
export function extractHouseNumber(
  rawInput: string,
  streetName?: string
): string | null {
  if (!rawInput || typeof rawInput !== "string") return null;

  // Remove CEP antes de buscar número da porta
  let working = rawInput.replace(/\b\d{5}-?\d{3}\b/g, " ").trim();
  if (!working) return null;

  // Se soubermos o nome da rua retornado pela API, removemos o prefixo correspondente
  // para não confundir "Rua 24" ou "Rua 7 de Setembro" com número da casa.
  if (streetName && streetName.trim().length > 0) {
    const normStreet = normalizeForMatch(streetName);
    const normWorking = normalizeForMatch(working);
    if (normStreet && normWorking.startsWith(normStreet)) {
      const streetTokens = normStreet.split(" ").filter(Boolean);
      const tokenPattern = streetTokens.map(escapeRegExp).join("[^a-z0-9]+");
      const prefixRegex = new RegExp(`^\\s*${tokenPattern}`, "i");
      const stripped = working
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(prefixRegex, "")
        .trim();
      if (stripped.length > 0) {
        working = stripped;
      } else {
        return null;
      }
    }
  }

  // 1) Padrão explícito após vírgula ou "nº" / "n." / "num"
  const explicitMatch = working.match(
    /(?:,\s*|\bn[º°.]?\s+|\bnum(?:ero)?\.?\s+)(\d{1,5}[a-zA-Z]?)\b/i
  );
  if (explicitMatch?.[1]) {
    return explicitMatch[1].toUpperCase();
  }

  // 2) Se working já começa com número depois de remover o nome da rua
  const leadingMatch = working.match(
    /^\s*(\d{1,5}[a-zA-Z]?)(?:\s*[-,]|$|\s+(?!de\b))/i
  );
  if (
    leadingMatch?.[1] &&
    working.length < rawInput.replace(/\b\d{5}-?\d{3}\b/g, " ").trim().length
  ) {
    return leadingMatch[1].toUpperCase();
  }

  // 3) Número no final do logradouro ou antes de " - Bairro" / ", Cidade"
  // Ignora números seguidos de "de <mês/palavra>" (ex.: "7 de Setembro") ou prefixos de rodovia/km
  const cleanedDates = working
    .replace(/\b\d{1,2}\s+de\s+[a-zA-ZÀ-ÿ]+/gi, " ")
    .replace(/\b(?:km|br|sp|mg|rj|pr|rs|ba|go|ce|pe|sc)\s*[-]?\s*\d+/gi, " ");

  const trailingMatch = cleanedDates.match(
    /(?:^|\s)(\d{1,5}[a-zA-Z]?)(?=\s*(?:[-,]|$))/
  );
  if (trailingMatch?.[1]) {
    return trailingMatch[1].toUpperCase();
  }

  return null;
}

function labelContainsNumber(label: string, num: string): boolean {
  const regex = new RegExp(
    `(?:^|[,\\s-])${escapeRegExp(num)}(?:$|[,\\s-])`,
    "i"
  );
  return regex.test(label);
}

/**
 * Garante que o número da casa digitado pelo usuário permaneça no endereço final
 * mesmo quando a Geoapify retorna apenas o nome da rua sem o número.
 */
export function preserveHouseNumber(
  rawInput: string,
  formattedLabel: string,
  apiHouseNumber?: string,
  streetName?: string
): string {
  const cleanLabel = formattedLabel.trim();
  const apiNum = apiHouseNumber?.trim();

  if (apiNum && labelContainsNumber(cleanLabel, apiNum)) {
    return cleanLabel;
  }

  const targetNum =
    apiNum || extractHouseNumber(rawInput, streetName) || undefined;
  if (!targetNum) {
    return cleanLabel;
  }

  if (labelContainsNumber(cleanLabel, targetNum)) {
    return cleanLabel;
  }

  const dashIdx = cleanLabel.indexOf(" - ");
  const commaIdx = cleanLabel.indexOf(",");

  if (commaIdx !== -1 && (dashIdx === -1 || commaIdx < dashIdx)) {
    return `${cleanLabel.slice(0, commaIdx)}, ${targetNum}${cleanLabel.slice(commaIdx)}`;
  }

  if (dashIdx !== -1) {
    return `${cleanLabel.slice(0, dashIdx)}, ${targetNum}${cleanLabel.slice(dashIdx)}`;
  }

  return `${cleanLabel}, ${targetNum}`;
}

/**
 * Limpa linhas coladas do WhatsApp (numerações, marcadores, horários de chat, linhas vazias).
 */
export function cleanBatchLines(lines: string[]): string[] {
  const cleaned: string[] = [];

  for (const raw of lines) {
    if (typeof raw !== "string") continue;

    let line = raw
      // Remove cabeçalho de mensagem copiada do WhatsApp: "[10:30, 27/11/2026] João: "
      .replace(
        /^\[\d{1,2}:\d{2}(?:,\s*\d{1,2}\/\d{1,2}\/\d{2,4})?\]\s*[^:]{1,40}:\s*/i,
        ""
      )
      .trim();

    // Remove numerações e marcadores repetidos no início: "1 - ", "1) ", "1. ", "• ", "- "
    let prev = "";
    while (line !== prev) {
      prev = line;
      line = line
        .replace(/^(?:\d{1,3}\s*[-.)–—:]\s*|[•●▪▫◦‣⁃*+\-–—]+\s*)/, "")
        .trim();
    }

    line = line.replace(/\s+/g, " ").trim();

    // Ignora linhas vazias, muito curtas ou apenas números
    if (line.length < 4 || /^\d+$/.test(line)) {
      continue;
    }

    cleaned.push(line);
  }

  return cleaned;
}

/**
 * Retorna o texto exato do endereço para enviar no Deep Link do GPS,
 * assegurando preservação do número da porta e sem incluir observações pessoais.
 */
export function getNavigationDestinationText(
  stop: Pick<RouteStop, "rawInput" | "formatted">
): string {
  return preserveHouseNumber(stop.rawInput, stop.formatted);
}

/**
 * Monta o Deep Link oficial do Waze ou Google Maps preservando o número exato do endereço.
 */
export function buildGpsDeepLink(
  stop: Pick<RouteStop, "rawInput" | "formatted">,
  gpsApp: GpsApp
): string {
  const destinationText = getNavigationDestinationText(stop);
  const encoded = encodeURIComponent(destinationText);

  if (gpsApp === "waze") {
    return `https://waze.com/ul?q=${encoded}&navigate=yes`;
  }

  return `https://www.google.com/maps/dir/?api=1&destination=${encoded}&travelmode=driving`;
}

/**
 * Monta o Deep Link para voltar ao ponto de saída ao concluir todas as entregas.
 */
export function buildOriginReturnDeepLink(
  origin: OriginPoint,
  gpsApp: GpsApp
): string {
  const encoded = encodeURIComponent(origin.label);
  if (gpsApp === "waze") {
    return `https://waze.com/ul?q=${encoded}&navigate=yes`;
  }
  return `https://www.google.com/maps/dir/?api=1&destination=${encoded}&travelmode=driving`;
}

/**
 * Monta uma URL do Google Maps com o trajeto completo (até 9 paradas intermediárias + destino)
 * para o entregador visualizar o desenho da rota no aplicativo caso queira.
 */
export function buildMultiStopGoogleMapsUrl(
  origin: OriginPoint,
  pendingStops: RouteStop[],
  returnToOrigin: boolean
): string {
  const originCoord = `${origin.lat},${origin.lon}`;
  if (pendingStops.length === 0) {
    return `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(originCoord)}&destination=${encodeURIComponent(origin.label)}&travelmode=driving`;
  }

  let destination: string;
  let waypointsList: RouteStop[];

  if (returnToOrigin) {
    destination = originCoord;
    waypointsList = pendingStops.slice(0, 9);
  } else {
    const lastStop = pendingStops[pendingStops.length - 1];
    destination = getNavigationDestinationText(lastStop);
    waypointsList = pendingStops.slice(0, -1).slice(0, 9);
  }

  const params = new URLSearchParams({
    api: "1",
    origin: originCoord,
    destination,
    travelmode: "driving",
  });

  if (waypointsList.length > 0) {
    params.set(
      "waypoints",
      waypointsList.map((s) => getNavigationDestinationText(s)).join("|")
    );
  }

  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

/**
 * Evita adicionar endereços duplicados comparando texto normalizado ou
 * coordenadas muito próximas (~15m) com o mesmo número de porta.
 */
export function isDuplicateStop(
  existing: Array<Pick<RouteStop, "formatted" | "lat" | "lon">>,
  candidate: Pick<RouteStop, "formatted" | "lat" | "lon">
): boolean {
  const normCandidate = normalizeForMatch(candidate.formatted);
  const candidateNum = extractHouseNumber(candidate.formatted) ?? "";

  return existing.some((item) => {
    if (normalizeForMatch(item.formatted) === normCandidate) {
      return true;
    }
    const closeCoords =
      Math.abs(item.lat - candidate.lat) < 0.00015 &&
      Math.abs(item.lon - candidate.lon) < 0.00015;
    if (!closeCoords) return false;

    const itemNum = extractHouseNumber(item.formatted) ?? "";
    return itemNum === candidateNum;
  });
}

const NOTE_SEGMENT_REGEX =
  /^(?:apto\.?|apartamento|ap\.?|bloco|bl\.?|condom[ií]nio|sala|loja|fundos|casa\s+dos\s+fundos|falar\s+com|entregar\s+para|cliente|port[aã]o|portaria|perto\s+d[eoa]|pr[oó]ximo\s+[aà]|ao\s+lado\s+d[eoa]|em\s+frente\s+[aà]|campainha|interfone|obs\.?:?|ref\.?:?)\b/i;

/**
 * Separa complementos e observações (ex.: "Apto 42", "Falar com Maria", "(portão azul)")
 * do endereço principal para melhorar a taxa de acerto da geocodificação e já preencher stop.note.
 */
export function splitAddressAndNote(rawLine: string): {
  cleanAddress: string;
  extractedNote?: string;
} {
  let working = rawLine
    .replace(
      /^\[\d{1,2}:\d{2}(?:,\s*\d{1,2}\/\d{1,2}\/\d{2,4})?\]\s*[^:]{1,40}:\s*/i,
      ""
    )
    .trim();

  let prev = "";
  while (working !== prev) {
    prev = working;
    working = working
      .replace(/^(?:\d{1,3}\s*[-.)–—:]\s*|[•●▪▫◦‣⁃*+\-–—]+\s*)/, "")
      .trim();
  }

  const notes: string[] = [];

  // 1) Extrai observações entre parênteses
  working = working.replace(/\(([^()]{2,80})\)/g, (_, inside: string) => {
    const trimmed = inside.trim();
    if (trimmed) notes.push(trimmed);
    return " ";
  });

  // 2) Avalia segmentos separados por " - " ou "|" antes de extrair sufixos inline
  const dashParts = working
    .split(/\s+[-–—]\s+|\s*\|\s*/)
    .map((p) => p.trim())
    .filter(Boolean);

  const keptDashParts: string[] = [];
  for (let i = 0; i < dashParts.length; i += 1) {
    let part = dashParts[i];
    if (i > 0 && NOTE_SEGMENT_REGEX.test(part)) {
      notes.push(part);
      continue;
    }

    // Extrai sufixos inline explícitos dentro do segmento ("falar com ...", "obs: ...", "ref: ...")
    const inlineMatch = part.match(
      /^(.{8,}?)\s+((?:falar\s+com|entregar\s+para|obs\.?:?|ref\.?:?)\s+.+)$/i
    );
    if (inlineMatch) {
      part = inlineMatch[1].trim();
      notes.push(inlineMatch[2].trim());
    }

    // Avalia sub-partes separadas por vírgula dentro do segmento (mantendo parte 0)
    const commaParts = part
      .split(",")
      .map((c) => c.trim())
      .filter(Boolean);

    if (commaParts.length > 1) {
      const keptCommaParts: string[] = [commaParts[0]];
      for (let j = 1; j < commaParts.length; j += 1) {
        const sub = commaParts[j];
        if (NOTE_SEGMENT_REGEX.test(sub)) {
          notes.push(sub);
        } else {
          keptCommaParts.push(sub);
        }
      }
      keptDashParts.push(keptCommaParts.join(", "));
    } else if (part) {
      keptDashParts.push(part);
    }
  }

  const cleanAddress = keptDashParts
    .join(" - ")
    .replace(/\s+/g, " ")
    .replace(/^[,\s-]+|[,\s-]+$/g, "")
    .trim();

  const extractedNote =
    notes.length > 0 ? notes.join(" • ").replace(/\s+/g, " ").trim() : undefined;

  return {
    cleanAddress: cleanAddress || working.replace(/\s+/g, " ").trim(),
    extractedNote,
  };
}

/**
 * Infere "Cidade - UF" a partir do rótulo do ponto de saída para evitar buscas ambíguas.
 */
export function inferCityContextFromOrigin(originLabel?: string): string | null {
  if (!originLabel) return null;
  const trimmed = originLabel.trim();
  if (
    !trimmed ||
    trimmed.startsWith("Minha localização atual") ||
    /^-?\d+\.\d+/.test(trimmed)
  ) {
    return null;
  }

  const cityStateMatch = trimmed.match(
    /(?:^|[,-])\s*([A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ\s'.]{1,40}\s*-\s*[A-Z]{2})\s*$/i
  );
  if (cityStateMatch?.[1]) {
    return cityStateMatch[1].trim();
  }

  const lastComma = trimmed.lastIndexOf(",");
  if (lastComma !== -1) {
    const candidate = trimmed
      .slice(lastComma + 1)
      .replace(/^\d+\s*[-–—]\s*/, "")
      .trim();
    if (
      candidate.length >= 3 &&
      !/^\d+$/.test(candidate) &&
      !/^\d+\s/.test(candidate)
    ) {
      return candidate;
    }
  }

  return null;
}

/**
 * Verifica se o texto digitado já possui CEP, UF ou nome da cidade de origem.
 */
export function hasCityOrUfOrCep(
  address: string,
  originCity: string | null
): boolean {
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
    .includes(cityOnly.normalize("NFD").replace(/[\u0300-\u036f]/g, ""));
}
