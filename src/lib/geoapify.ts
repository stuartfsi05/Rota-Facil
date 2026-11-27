import "server-only";

export const GEOAPIFY_BASE_URL = "https://api.geoapify.com/v1";

/**
 * Lê a chave da Geoapify exclusivamente no servidor.
 * Retorna null se não estiver configurada ou ainda estiver com o valor de exemplo.
 */
export function getGeoapifyApiKey(): string | null {
  const raw = process.env.GEOAPIFY_API_KEY?.trim();
  if (!raw || raw === "sua_chave_aqui") {
    return null;
  }
  return raw;
}

export class GeoapifyHttpError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "GeoapifyHttpError";
    this.status = status;
  }
}

export async function fetchGeoapifyJson<T>(
  url: string,
  init?: RequestInit,
  timeoutMs = 10000
): Promise<T> {
  const response = await fetch(url, {
    ...init,
    cache: "no-store",
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!response.ok) {
    throw new GeoapifyHttpError(
      `Geoapify retornou HTTP ${response.status}`,
      response.status
    );
  }

  return (await response.json()) as T;
}
