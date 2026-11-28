import { describe, expect, it } from "vitest";
import {
  buildGpsDeepLink,
  buildMultiStopGoogleMapsUrl,
  cleanBatchLines,
  extractHouseNumber,
  formatGeoapifyItem,
  hasCityOrUfOrCep,
  inferCityContextFromOrigin,
  isDuplicateStop,
  preserveHouseNumber,
  splitAddressAndNote,
} from "@/lib/addressUtils";

describe("addressUtils", () => {
  it("preserva o número da casa digitado quando a sugestão da API vem sem número", () => {
    const merged = preserveHouseNumber(
      "Av. Brasil 450",
      "Avenida Brasil - Jardim América, São Paulo - SP",
      "",
      "Avenida Brasil"
    );
    expect(merged).toContain("450");
    expect(merged).toBe(
      "Avenida Brasil, 450 - Jardim América, São Paulo - SP"
    );
  });

  it("não confunde número no nome da rua com número da casa", () => {
    expect(extractHouseNumber("Rua 7 de Setembro", "Rua 7 de Setembro")).toBeNull();
    expect(extractHouseNumber("Rua 7 de Setembro")).toBeNull();
    expect(extractHouseNumber("Rua 7 de Setembro 450", "Rua 7 de Setembro")).toBe(
      "450"
    );
    expect(extractHouseNumber("Rua das Flores, 120B - CEP 13000-000")).toBe(
      "120B"
    );
  });

  it("limpa numerações, marcadores e cabeçalhos colados do WhatsApp", () => {
    const cleaned = cleanBatchLines([
      "",
      "   ",
      "1 - Rua das Flores, 120 - Centro",
      "• Av. Brasil, 450",
      "[10:15, 27/11/2026] Cliente: 3) Rua Goiás, 88",
      "12",
      "ok",
    ]);

    expect(cleaned).toEqual([
      "Rua das Flores, 120 - Centro",
      "Av. Brasil, 450",
      "Rua Goiás, 88",
    ]);
  });

  it("gera Deep Links do Waze e Google Maps com o número exato do endereço", () => {
    const stop = {
      rawInput: "Rua Vergueiro 1280",
      formatted: "Rua Vergueiro - Vila Mariana, São Paulo - SP",
    };

    const wazeUrl = buildGpsDeepLink(stop, "waze");
    const mapsUrl = buildGpsDeepLink(stop, "google_maps");

    expect(wazeUrl.startsWith("https://waze.com/ul?q=")).toBe(true);
    expect(wazeUrl.endsWith("&navigate=yes")).toBe(true);
    expect(decodeURIComponent(wazeUrl)).toContain("1280");

    expect(mapsUrl.startsWith("https://www.google.com/maps/dir/?api=1&destination=")).toBe(
      true
    );
    expect(mapsUrl.endsWith("&travelmode=driving")).toBe(true);
    expect(decodeURIComponent(mapsUrl)).toContain("1280");
  });

  it("formata resultados JSON e GeoJSON da Geoapify corretamente", () => {
    const item = formatGeoapifyItem({
      place_id: "abc123",
      street: "Rua XV de Novembro",
      housenumber: "200",
      suburb: "Centro",
      city: "Curitiba",
      state_code: "PR",
      lat: -25.4284,
      lon: -49.2733,
    });

    expect(item).toEqual({
      id: "abc123",
      label: "Rua XV de Novembro, 200 - Centro, Curitiba - PR",
      street: "Rua XV de Novembro",
      housenumber: "200",
      suburb: "Centro",
      city: "Curitiba",
      lat: -25.4284,
      lon: -49.2733,
    });
  });

  it("identifica paradas duplicadas sem bloquear números diferentes na mesma quadra", () => {
    const existing = [
      {
        formatted: "Avenida Brasil, 450 - Jardim América, Campinas - SP",
        lat: -22.89,
        lon: -47.05,
      },
    ];

    expect(
      isDuplicateStop(existing, {
        formatted: "Avenida Brasil, 450 - Jardim America, Campinas - SP",
        lat: -22.89,
        lon: -47.05,
      })
    ).toBe(true);

    expect(
      isDuplicateStop(existing, {
        formatted: "Avenida Brasil, 452 - Jardim América, Campinas - SP",
        lat: -22.89001,
        lon: -47.05001,
      })
    ).toBe(false);
  });

  it("separa complementos e observações de linhas do WhatsApp sem perder a cidade", () => {
    expect(
      splitAddressAndNote(
        "1 - Av. Paulista, 1000 - Apto 42 Falar com Maria - São Paulo"
      )
    ).toEqual({
      cleanAddress: "Av. Paulista, 1000 - São Paulo",
      extractedNote: "Apto 42 Falar com Maria",
    });

    expect(
      splitAddressAndNote("2 - Rua das Flores, 120 - Centro (portão azul)")
    ).toEqual({
      cleanAddress: "Rua das Flores, 120 - Centro",
      extractedNote: "portão azul",
    });

    expect(
      inferCityContextFromOrigin("Praça da Sé - Glicério, São Paulo - SP")
    ).toBe("São Paulo - SP");
    expect(
      inferCityContextFromOrigin("Rua A, 10 - Campinas - SP")
    ).toBe("Campinas - SP");
    expect(inferCityContextFromOrigin("Hortolândia - SP")).toBe(
      "Hortolândia - SP"
    );
    expect(inferCityContextFromOrigin("Minha localização atual (GPS)")).toBeNull();

    expect(hasCityOrUfOrCep("Rua Augusta, 500", "Campinas - SP")).toBe(false);
    expect(hasCityOrUfOrCep("Av. Brasil, 450, Campinas", "Campinas - SP")).toBe(
      true
    );
    expect(hasCityOrUfOrCep("Rua A, 10 - Sumaré - SP", "Campinas - SP")).toBe(
      true
    );

    const multiUrl = buildMultiStopGoogleMapsUrl(
      { lat: -22.9, lon: -47.06, label: "Saída" },
      [
        {
          id: "s1",
          rawInput: "Rua A, 10",
          formatted: "Rua A, 10 - Campinas - SP",
          lat: -22.91,
          lon: -47.07,
        },
        {
          id: "s2",
          rawInput: "Av. Brasil, 500",
          formatted: "Av. Brasil, 500 - Campinas - SP",
          lat: -22.89,
          lon: -47.06,
        },
      ],
      false
    );
    expect(multiUrl).toContain("origin=-22.9%2C-47.06");
    expect(multiUrl).toContain("waypoints=Rua+A%2C+10");
    expect(multiUrl).toContain("destination=Av.+Brasil%2C+500");
  });

  it("evita cidade duplicada quando suburb repete city e padroniza UF por extenso", () => {
    const streetItem = formatGeoapifyItem({
      place_id: "c1",
      street: "Rua A",
      housenumber: "10",
      suburb: "Campinas",
      city: "Campinas",
      state: "São Paulo",
      lat: -22.9,
      lon: -47.06,
    });
    expect(streetItem?.label).toBe("Rua A, 10 - Campinas - SP");

    const cityOnlyItem = formatGeoapifyItem({
      place_id: "c2",
      name: "Hortolândia",
      suburb: "Hortolândia",
      city: "Hortolândia",
      state: "São Paulo",
      lat: -22.85,
      lon: -47.22,
    });
    expect(cityOnlyItem?.label).toBe("Hortolândia - SP");

    const fallbackFormattedOnly = formatGeoapifyItem({
      place_id: "c3",
      formatted: "Rua B, Centro, Campinas, Campinas, Brasil",
      lat: -22.9,
      lon: -47.06,
    });
    expect(fallbackFormattedOnly?.label).toBe("Rua B, Centro, Campinas");
  });
});
