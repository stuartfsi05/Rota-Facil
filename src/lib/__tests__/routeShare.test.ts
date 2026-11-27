import { describe, expect, it } from "vitest";
import {
  buildWhatsAppRouteMessage,
  decodeShareableRoute,
  encodeShareableRoute,
} from "@/lib/routeShare";
import type { OriginPoint, RouteStop, RouteSummary } from "@/types/route";

const origin: OriginPoint = {
  lat: -23.55052,
  lon: -46.633308,
  label: "Praça da Sé - Glicério, São Paulo - SP",
};

const stops: RouteStop[] = [
  {
    id: "s1",
    rawInput: "Av. Paulista, 1000",
    formatted: "Avenida Paulista, 1000 - Bela Vista, São Paulo - SP",
    lat: -23.5649,
    lon: -46.652,
    note: "Portão azul • Falar com Maria",
    sequenceNumber: 1,
  },
  {
    id: "s2",
    rawInput: "Rua Augusta, 500",
    formatted: "Rua Augusta, 500 - Consolação, São Paulo - SP",
    lat: -23.5518,
    lon: -46.6534,
    sequenceNumber: 2,
  },
];

const summary: RouteSummary = {
  totalDistanceKm: 5.7,
  totalTimeMin: 12,
  usedFallback: false,
};

describe("routeShare", () => {
  it("codifica e decodifica um roteiro com acentos, observações e retorno à saída", () => {
    const token = encodeShareableRoute(origin, stops, true, summary);
    const decoded = decodeShareableRoute(`#rota=${token}`);

    expect(decoded).not.toBeNull();
    expect(decoded?.origin.label).toBe(origin.label);
    expect(decoded?.returnToOrigin).toBe(true);
    expect(decoded?.routeSummary).toEqual(summary);
    expect(decoded?.stops).toHaveLength(2);
    expect(decoded?.stops[0].formatted).toContain("1000");
    expect(decoded?.stops[0].note).toBe("Portão azul • Falar com Maria");
    expect(decoded?.stops[1].note).toBeUndefined();
  });

  it("rejeita tokens inválidos, vazios ou com coordenadas fora do intervalo", () => {
    expect(decodeShareableRoute("")).toBeNull();
    expect(decodeShareableRoute("#rota=nao_e_valido!!!")).toBeNull();

    const invalidPayload = btoa(
      JSON.stringify({
        v: 1,
        o: [250, -46.6, "Origem inválida"],
        r: 0,
        m: [5, 10, 0],
        s: [[-23.5, -46.6, "Rua A, 10", "Rua A, 10"]],
      })
    );
    expect(decodeShareableRoute(`#rota=${invalidPayload}`)).toBeNull();
  });

  it("monta mensagem amigável do WhatsApp com lista numerada e link compartilhável", () => {
    const url = "https://rota-facil.vercel.app/#rota=abc123";
    const message = buildWhatsAppRouteMessage(origin, stops, summary, url);

    expect(message).toContain("Rota Fácil — 2 entregas");
    expect(message).toContain("1. Avenida Paulista, 1000");
    expect(message).toContain("(Portão azul • Falar com Maria)");
    expect(message).toContain(url);
  });
});
