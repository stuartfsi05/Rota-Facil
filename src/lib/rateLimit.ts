import { NextRequest, NextResponse } from "next/server";

interface BucketRecord {
  timestamps: number[];
}

const buckets = new Map<string, BucketRecord>();
const MAX_BUCKETS = 2000;

function extractClientIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "local";
}

/**
 * Protege endpoints contra abuso de cota (janela deslizante por IP) e requisições cross-site.
 */
export function enforceApiProtection(
  request: NextRequest,
  bucketName: string,
  limit: number,
  windowMs = 60_000
): NextResponse | null {
  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite === "cross-site") {
    return NextResponse.json(
      { error: "Requisição não autorizada fora do aplicativo." },
      { status: 403 }
    );
  }

  const ip = extractClientIp(request);
  const key = `${bucketName}:${ip}`;
  const now = Date.now();
  const cutoff = now - windowMs;

  if (buckets.size >= MAX_BUCKETS && !buckets.has(key)) {
    while (buckets.size >= MAX_BUCKETS) {
      const oldestKey = buckets.keys().next().value;
      if (!oldestKey) break;
      buckets.delete(oldestKey);
    }
  }

  const existing = buckets.get(key);
  const recent = existing
    ? existing.timestamps.filter((ts) => ts > cutoff)
    : [];

  if (recent.length >= limit) {
    return NextResponse.json(
      {
        error:
          "Muitas buscas seguidas em pouco tempo. Aguarde alguns segundos e tente novamente.",
      },
      { status: 429 }
    );
  }

  recent.push(now);
  buckets.set(key, { timestamps: recent });
  return null;
}

export function resetRateLimitForTests(): void {
  buckets.clear();
}
