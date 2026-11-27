import { describe, expect, it } from "vitest";
import {
  buildGpsDeepLink,
  cleanBatchLines,
  extractHouseNumber,
  formatGeoapifyItem,
  preserveHouseNumber,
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
});
