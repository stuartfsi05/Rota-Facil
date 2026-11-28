import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET as autocompleteGet } from "@/app/api/autocomplete/route";
import { GET as reverseGeocodeGet } from "@/app/api/reverse-geocode/route";
import { POST as geocodeBatchPost } from "@/app/api/geocode-batch/route";
import { POST as optimizeRoutePost } from "@/app/api/optimize-route/route";
import { resetRateLimitForTests } from "@/lib/rateLimit";

describe("API Route Handlers", () => {
  const originalEnv = process.env.GEOAPIFY_API_KEY;
  const originalFetch = global.fetch;

  beforeEach(() => {
    process.env.GEOAPIFY_API_KEY = "test-secret-key";
    resetRateLimitForTests();
  });

  afterEach(() => {
    process.env.GEOAPIFY_API_KEY = originalEnv;
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("valida tamanho mínimo e máximo de text em GET /api/autocomplete", async () => {
    const req = new NextRequest("http://localhost:3000/api/autocomplete?text=ab");
    const res = await autocompleteGet(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.suggestions).toEqual([]);
    expect(body.error).toContain("3 letras");

    const longText = "a".repeat(201);
    const longReq = new NextRequest(
      `http://localhost:3000/api/autocomplete?text=${longText}`
    );
    const longRes = await autocompleteGet(longReq);
    expect(longRes.status).toBe(400);
  });

  it("consulta Geoapify com filter=countrycode:br e bias=proximity em GET /api/autocomplete", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          results: [
            {
              place_id: "p1",
              street: "Rua Augusta",
              housenumber: "500",
              suburb: "Consolação",
              city: "São Paulo",
              state_code: "SP",
              lat: -23.553,
              lon: -46.654,
            },
          ],
        }),
        { status: 200 }
      )
    );
    global.fetch = fetchMock as unknown as typeof fetch;

    const req = new NextRequest(
      "http://localhost:3000/api/autocomplete?text=Rua%20Augusta&lat=-23.55&lon=-46.63"
    );
    const res = await autocompleteGet(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.suggestions).toHaveLength(1);
    expect(body.suggestions[0].label).toContain("Rua Augusta, 500");

    const calledUrl = String(fetchMock.mock.calls[0][0]);
    expect(calledUrl).toContain("filter=countrycode%3Abr");
    expect(calledUrl).toContain("bias=proximity%3A-46.63%2C-23.55");

    // Verifica injeção de originLabel quando há número e nenhuma cidade informada
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ results: [] }), { status: 200 })
    );
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ results: [] }), { status: 200 })
    );
    const ctxReq = new NextRequest(
      "http://localhost:3000/api/autocomplete?text=Rua%20Conceicao%20233&lat=-22.9&lon=-47.06&originLabel=Rua%20A%2C%2010%20-%20Campinas%20-%20SP"
    );
    await autocompleteGet(ctxReq);
    const firstCtxText = new URL(
      String(fetchMock.mock.calls[1][0])
    ).searchParams.get("text");
    expect(firstCtxText).toBe("Rua Conceicao 233, Campinas - SP");
    const fallbackCtxText = new URL(
      String(fetchMock.mock.calls[2][0])
    ).searchParams.get("text");
    expect(fallbackCtxText).toBe("Rua Conceicao 233");
  });

  it("valida coordenadas em GET /api/reverse-geocode e formata endereço", async () => {
    const badReq = new NextRequest(
      "http://localhost:3000/api/reverse-geocode?lat=abc&lon=-46.6"
    );
    const badRes = await reverseGeocodeGet(badReq);
    expect(badRes.status).toBe(400);

    global.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          results: [
            {
              street: "Avenida Paulista",
              housenumber: "1000",
              suburb: "Bela Vista",
              city: "São Paulo",
              state_code: "SP",
              lat: -23.561,
              lon: -46.655,
            },
          ],
        }),
        { status: 200 }
      )
    ) as unknown as typeof fetch;

    const okReq = new NextRequest(
      "http://localhost:3000/api/reverse-geocode?lat=-23.561&lon=-46.655"
    );
    const okRes = await reverseGeocodeGet(okReq);
    expect(okRes.status).toBe(200);
    const okBody = await okRes.json();
    expect(okBody.label).toContain("Avenida Paulista");
  });

  it("limita 50 linhas e separa found/notFound preservando número em POST /api/geocode-batch", async () => {
    const tooMany = Array.from({ length: 51 }, (_, i) => `Rua Teste, ${i + 10}`);
    const overReq = new NextRequest("http://localhost:3000/api/geocode-batch", {
      method: "POST",
      body: JSON.stringify({ lines: tooMany }),
    });
    const overRes = await geocodeBatchPost(overReq);
    expect(overRes.status).toBe(400);

    global.fetch = vi
      .fn()
      .mockImplementation(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("Rua+Inexistente") || url.includes("Rua%20Inexistente")) {
          return new Response(JSON.stringify({ results: [] }), { status: 200 });
        }
        return new Response(
          JSON.stringify({
            results: [
              {
                street: "Rua das Flores",
                suburb: "Centro",
                city: "Campinas",
                state_code: "SP",
                lat: -22.9,
                lon: -47.06,
              },
            ],
          }),
          { status: 200 }
        );
      }) as unknown as typeof fetch;

    const req = new NextRequest("http://localhost:3000/api/geocode-batch", {
      method: "POST",
      body: JSON.stringify({
        lines: ["1 - Rua das Flores 320", "• Rua Inexistente 999"],
        biasLat: -22.9,
        biasLon: -47.06,
      }),
    });

    const res = await geocodeBatchPost(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.found).toHaveLength(1);
    expect(body.found[0].formatted).toContain("320");
    expect(body.notFound).toEqual(["Rua Inexistente 999"]);

    const exactLimit = Array.from({ length: 50 }, (_, i) => `Rua Limite, ${i + 10}`);
    const exactReq = new NextRequest("http://localhost:3000/api/geocode-batch", {
      method: "POST",
      body: JSON.stringify({ lines: exactLimit }),
    });
    const exactRes = await geocodeBatchPost(exactReq);
    expect(exactRes.status).toBe(200);
    const exactBody = await exactRes.json();
    expect(exactBody.found).toHaveLength(50);
  });

  it("retorna parada única sem chamar Geoapify e usa ordem da Geoapify quando disponível", async () => {
    const fetchMock = vi.fn();
    global.fetch = fetchMock as unknown as typeof fetch;

    const singleReq = new NextRequest(
      "http://localhost:3000/api/optimize-route",
      {
        method: "POST",
        body: JSON.stringify({
          origin: { lat: -22.9, lon: -47.06, label: "Saída" },
          returnToOrigin: false,
          stops: [
            {
              id: "s1",
              rawInput: "Rua A, 10",
              formatted: "Rua A, 10",
              lat: -22.91,
              lon: -47.07,
            },
          ],
        }),
      }
    );

    const singleRes = await optimizeRoutePost(singleReq);
    expect(singleRes.status).toBe(200);
    expect(fetchMock).not.toHaveBeenCalled();

    // Agora testa 2 paradas com sucesso na Geoapify Route Planner e extração de legs[]
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          features: [
            {
              properties: {
                distance: 14800,
                time: 2280,
                legs: [
                  { from_waypoint_index: 0, to_waypoint_index: 1, distance: 1200, time: 180 },
                  { from_waypoint_index: 1, to_waypoint_index: 2, distance: 13600, time: 2100 },
                ],
                actions: [
                  { type: "start", waypoint_index: 0 },
                  { type: "job", job_index: 1, job_id: "s2", waypoint_index: 1 },
                  { type: "job", job_index: 0, job_id: "s1", waypoint_index: 2 },
                  { type: "end" },
                ],
              },
            },
          ],
        }),
        { status: 200 }
      )
    );

    const multiReq = new NextRequest(
      "http://localhost:3000/api/optimize-route",
      {
        method: "POST",
        body: JSON.stringify({
          origin: { lat: -22.9, lon: -47.06, label: "Saída" },
          returnToOrigin: false,
          stops: [
            {
              id: "s1",
              rawInput: "Rua Longe, 10",
              formatted: "Rua Longe, 10",
              lat: -22.95,
              lon: -47.12,
            },
            {
              id: "s2",
              rawInput: "Rua Perto, 20",
              formatted: "Rua Perto, 20",
              lat: -22.905,
              lon: -47.062,
            },
          ],
        }),
      }
    );

    const multiRes = await optimizeRoutePost(multiReq);
    expect(multiRes.status).toBe(200);
    const multiBody = await multiRes.json();
    expect(multiBody.usedFallback).toBe(false);
    expect(multiBody.optimizationSource).toBe("geoapify");
    expect(multiBody.totalDistanceKm).toBe(14.8);
    expect(multiBody.totalTimeMin).toBe(38);
    expect(multiBody.orderedStops.map((s: { id: string }) => s.id)).toEqual([
      "s2",
      "s1",
    ]);
    expect(multiBody.orderedStops[0].legDistanceKm).toBe(1.2);
    expect(multiBody.orderedStops[0].legDurationMin).toBe(3);
    expect(multiBody.orderedStops[1].legDistanceKm).toBe(13.6);
    expect(multiBody.orderedStops[1].legDurationMin).toBe(35);

    const sentWithoutReturn = JSON.parse(String(fetchMock.mock.calls[0][1].body));
    expect(sentWithoutReturn.agents[0].end_location).toBeUndefined();

    // Testa returnToOrigin: true enviando end_location e limite máximo de 100 paradas
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          features: [
            {
              properties: {
                distance: 18200,
                time: 2700,
                actions: [
                  { type: "start" },
                  { type: "job", job_index: 0, job_id: "s1" },
                  { type: "job", job_index: 1, job_id: "s2" },
                  { type: "end" },
                ],
              },
            },
          ],
        }),
        { status: 200 }
      )
    );

    const returnReq = new NextRequest(
      "http://localhost:3000/api/optimize-route",
      {
        method: "POST",
        body: JSON.stringify({
          origin: { lat: -22.9, lon: -47.06, label: "Saída" },
          returnToOrigin: true,
          stops: [
            {
              id: "s1",
              rawInput: "Rua A, 10",
              formatted: "Rua A, 10",
              lat: -22.95,
              lon: -47.12,
            },
            {
              id: "s2",
              rawInput: "Rua B, 20",
              formatted: "Rua B, 20",
              lat: -22.905,
              lon: -47.062,
            },
          ],
        }),
      }
    );
    const returnRes = await optimizeRoutePost(returnReq);
    expect(returnRes.status).toBe(200);
    const sentWithReturn = JSON.parse(String(fetchMock.mock.calls[1][1].body));
    expect(sentWithReturn.agents[0].end_location).toEqual([-47.06, -22.9]);

    const tooManyStops = Array.from({ length: 101 }, (_, i) => ({
      id: `stop-${i}`,
      rawInput: `Rua ${i}, 10`,
      formatted: `Rua ${i}, 10`,
      lat: -22.9,
      lon: -47.06,
    }));
    const overStopsReq = new NextRequest(
      "http://localhost:3000/api/optimize-route",
      {
        method: "POST",
        body: JSON.stringify({
          origin: { lat: -22.9, lon: -47.06, label: "Saída" },
          returnToOrigin: false,
          stops: tooManyStops,
        }),
      }
    );
    const overStopsRes = await optimizeRoutePost(overStopsReq);
    expect(overStopsRes.status).toBe(400);
  });

  it("aciona fallback local automaticamente quando a Geoapify falha", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValue(new Response("Too Many Requests", { status: 429 })) as unknown as typeof fetch;

    const req = new NextRequest("http://localhost:3000/api/optimize-route", {
      method: "POST",
      body: JSON.stringify({
        origin: { lat: -22.9, lon: -47.06, label: "Saída" },
        returnToOrigin: false,
        stops: [
          {
            id: "longe",
            rawInput: "Rua Longe, 10",
            formatted: "Rua Longe, 10",
            lat: -22.96,
            lon: -47.14,
          },
          {
            id: "perto",
            rawInput: "Rua Perto, 20",
            formatted: "Rua Perto, 20",
            lat: -22.903,
            lon: -47.061,
          },
        ],
      }),
    });

    const res = await optimizeRoutePost(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.usedFallback).toBe(true);
    expect(body.orderedStops.map((s: { id: string }) => s.id)).toEqual([
      "perto",
      "longe",
    ]);
  });

  it("separa endereços longe (> 80km) em farAway e preserva observação em POST /api/geocode-batch", async () => {
    global.fetch = vi
      .fn()
      .mockImplementation(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("Distante")) {
          return new Response(
            JSON.stringify({
              results: [
                {
                  street: "Rua Distante",
                  city: "Rio de Janeiro",
                  state_code: "RJ",
                  lat: -22.9068,
                  lon: -43.1729,
                },
              ],
            }),
            { status: 200 }
          );
        }
        return new Response(
          JSON.stringify({
            results: [
              {
                street: "Rua Augusta",
                suburb: "Consolação",
                city: "São Paulo",
                state_code: "SP",
                lat: -23.5518,
                lon: -46.6534,
              },
            ],
          }),
          { status: 200 }
        );
      }) as unknown as typeof fetch;

    const req = new NextRequest("http://localhost:3000/api/geocode-batch", {
      method: "POST",
      body: JSON.stringify({
        lines: [
          "1 - Rua Augusta, 500 - Apto 12 (portão azul)",
          "2 - Rua Distante, 10",
        ],
        biasLat: -23.5505,
        biasLon: -46.6333,
        originLabel: "Praça da Sé, São Paulo - SP",
      }),
    });

    const res = await geocodeBatchPost(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.found).toHaveLength(1);
    expect(body.found[0].note).toContain("Apto 12");
    expect(body.found[0].note).toContain("portão azul");
    expect(body.farAway).toHaveLength(1);
    expect(body.farAway[0].distanceKm).toBeGreaterThan(80);
  });

  it("bloqueia excesso de chamadas com HTTP 429 e suporta returnDestination em optimize-route", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          features: [
            {
              properties: {
                distance: 4000,
                time: 600,
                actions: [
                  { type: "job", job_index: 0, job_id: "s1" },
                  { type: "job", job_index: 1, job_id: "s2" },
                ],
              },
            },
          ],
        }),
        { status: 200 }
      )
    );
    global.fetch = fetchMock as unknown as typeof fetch;

    const req = new NextRequest("http://localhost:3000/api/optimize-route", {
      method: "POST",
      body: JSON.stringify({
        origin: { lat: -23.58, lon: -46.66, label: "Rua Atual" },
        returnToOrigin: true,
        returnDestination: { lat: -23.55, lon: -46.63, label: "Depósito" },
        stops: [
          {
            id: "s1",
            rawInput: "Rua A, 10",
            formatted: "Rua A, 10",
            lat: -23.57,
            lon: -46.65,
          },
          {
            id: "s2",
            rawInput: "Rua B, 20",
            formatted: "Rua B, 20",
            lat: -23.56,
            lon: -46.64,
          },
        ],
      }),
    });

    const res = await optimizeRoutePost(req);
    expect(res.status).toBe(200);
    const sent = JSON.parse(String(fetchMock.mock.calls[0][1].body));
    expect(sent.agents[0].start_location).toEqual([-46.66, -23.58]);
    expect(sent.agents[0].end_location).toEqual([-46.63, -23.55]);
    expect(sent.type).toBe("balanced");

    // Verifica preservação de ordem manual com métricas por trecho via /v1/routing
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          features: [
            {
              properties: {
                distance: 6200,
                time: 720,
                legs: [
                  { distance: 2500, time: 300 },
                  { distance: 3700, time: 420 },
                ],
              },
            },
          ],
        }),
        { status: 200 }
      )
    );
    const manualReq = new NextRequest(
      "http://localhost:3000/api/optimize-route",
      {
        method: "POST",
        body: JSON.stringify({
          origin: { lat: -23.58, lon: -46.66, label: "Saída" },
          returnToOrigin: false,
          preserveOrder: true,
          stops: [
            {
              id: "m1",
              rawInput: "Rua Primeira, 10",
              formatted: "Rua Primeira, 10",
              lat: -23.56,
              lon: -46.64,
            },
            {
              id: "m2",
              rawInput: "Rua Segunda, 20",
              formatted: "Rua Segunda, 20",
              lat: -23.57,
              lon: -46.65,
            },
          ],
        }),
      }
    );
    const manualRes = await optimizeRoutePost(manualReq);
    expect(manualRes.status).toBe(200);
    const manualBody = await manualRes.json();
    expect(manualBody.optimizationSource).toBe("manual");
    expect(manualBody.orderedStops.map((s: { id: string }) => s.id)).toEqual([
      "m1",
      "m2",
    ]);
    expect(manualBody.orderedStops[0].legDistanceKm).toBe(2.5);
    expect(manualBody.orderedStops[0].legDurationMin).toBe(5);
    expect(manualBody.orderedStops[1].legDistanceKm).toBe(3.7);
    expect(manualBody.orderedStops[1].legDurationMin).toBe(7);

    for (let i = 0; i < 20; i += 1) {
      await autocompleteGet(
        new NextRequest("http://localhost:3000/api/autocomplete?text=ab", {
          headers: { "x-forwarded-for": "198.51.100.9" },
        })
      );
    }
    for (let i = 0; i < 40; i += 1) {
      await autocompleteGet(
        new NextRequest("http://localhost:3000/api/autocomplete?text=ab", {
          headers: { "x-forwarded-for": "198.51.100.9" },
        })
      );
    }
    const limitedRes = await autocompleteGet(
      new NextRequest("http://localhost:3000/api/autocomplete?text=ab", {
        headers: { "x-forwarded-for": "198.51.100.9" },
      })
    );
    expect(limitedRes.status).toBe(429);

    // Verifica proteção cross-site (403) e limite exato de 20/min em POST /api/geocode-batch
    const crossSiteRes = await geocodeBatchPost(
      new NextRequest("http://localhost:3000/api/geocode-batch", {
        method: "POST",
        headers: {
          "sec-fetch-site": "cross-site",
          "x-forwarded-for": "198.51.100.44",
        },
        body: JSON.stringify({ lines: ["Rua A, 10"] }),
      })
    );
    expect(crossSiteRes.status).toBe(403);

    for (let i = 0; i < 20; i += 1) {
      const okBatch = await geocodeBatchPost(
        new NextRequest("http://localhost:3000/api/geocode-batch", {
          method: "POST",
          headers: { "x-forwarded-for": "198.51.100.45" },
          body: JSON.stringify({ lines: [] }),
        })
      );
      expect(okBatch.status).toBe(400);
    }
    const blockedBatch = await geocodeBatchPost(
      new NextRequest("http://localhost:3000/api/geocode-batch", {
        method: "POST",
        headers: { "x-forwarded-for": "198.51.100.45" },
        body: JSON.stringify({ lines: [] }),
      })
    );
    expect(blockedBatch.status).toBe(429);
  });
});
