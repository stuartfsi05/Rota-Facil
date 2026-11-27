import "server-only";
import { extractHouseNumber } from "@/lib/addressUtils";

interface ViaCepPayload {
  erro?: boolean;
  cep?: string;
  logradouro?: string;
  bairro?: string;
  localidade?: string;
  uf?: string;
}

const cepCache = new Map<string, ViaCepPayload | null>();
const MAX_CEP_CACHE = 200;

/**
 * Quando o texto contém um CEP brasileiro (ex.: 01001-000), consulta gratuitamente
 * o ViaCEP (sem consumir créditos da Geoapify) e enriquece o endereço com rua, bairro e cidade.
 */
export async function resolveCepIfPresent(text: string): Promise<string> {
  const match = text.match(/\b(\d{5})-?(\d{3})\b/);
  if (!match) return text;

  const cepDigits = `${match[1]}${match[2]}`;
  const houseNumber = extractHouseNumber(text);

  let data = cepCache.get(cepDigits);
  if (data === undefined) {
    try {
      const response = await fetch(
        `https://viacep.com.br/ws/${cepDigits}/json/`,
        {
          cache: "force-cache",
          signal: AbortSignal.timeout(2500),
        }
      );

      if (!response.ok) {
        return text;
      }

      const json = (await response.json()) as ViaCepPayload;
      if (!json || json.erro || typeof json.localidade !== "string") {
        data = null;
      } else {
        data = json;
      }

      if (cepCache.size >= MAX_CEP_CACHE) {
        cepCache.clear();
      }
      cepCache.set(cepDigits, data);
    } catch {
      return text;
    }
  }

  if (!data || !data.localidade) {
    return text;
  }

  const street = data.logradouro?.trim();
  const suburb = data.bairro?.trim();
  const cityState = data.uf
    ? `${data.localidade.trim()} - ${data.uf.trim()}`
    : data.localidade.trim();

  if (street) {
    const streetWithNum = houseNumber ? `${street}, ${houseNumber}` : street;
    return [streetWithNum, suburb, cityState].filter(Boolean).join(", ");
  }

  // CEP único da cidade (sem logradouro específico): mantém o texto original + cidade/UF
  const withoutCep = text.replace(/\b\d{5}-?\d{3}\b/g, " ").trim();
  return withoutCep ? `${withoutCep}, ${cityState}` : cityState;
}
