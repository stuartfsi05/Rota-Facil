"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  AlertCircle,
  ClipboardPaste,
  Loader2,
  MapPin,
  Mic,
  MicOff,
  PackageCheck,
  Route as RouteIcon,
  Trash2,
} from "lucide-react";
import { BatchPasteModal } from "@/components/BatchPasteModal";
import { extractHouseNumber, preserveHouseNumber } from "@/lib/addressUtils";
import type {
  AddressSuggestion,
  AutocompleteResponse,
  OptimizeRouteResponse,
  OriginPoint,
  RouteStop,
  RouteSummary,
} from "@/types/route";

interface StepStopsProps {
  origin: OriginPoint;
  stops: RouteStop[];
  returnToOrigin: boolean;
  onChangeOriginClick: () => void;
  onAddStop: (stop: Omit<RouteStop, "sequenceNumber">) => void;
  onAddStopsBatch: (stops: Array<Omit<RouteStop, "sequenceNumber">>) => void;
  onRemoveStop: (id: string) => void;
  onUpdateStopNote: (id: string, note: string) => void;
  onUpdateStopAddress: (id: string, formatted: string, rawInput?: string) => void;
  onToggleReturnToOrigin: (value: boolean) => void;
  onRouteOptimized: (orderedStops: RouteStop[], summary: RouteSummary) => void;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

function generateId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `stop-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

const subscribeNoop = () => () => {};

function useSpeechSupported(): boolean {
  return useSyncExternalStore(
    subscribeNoop,
    () => Boolean(getSpeechRecognitionCtor()),
    () => false
  );
}

export function StepStops({
  origin,
  stops,
  returnToOrigin,
  onChangeOriginClick,
  onAddStop,
  onAddStopsBatch,
  onRemoveStop,
  onUpdateStopNote,
  onUpdateStopAddress,
  onToggleReturnToOrigin,
  onRouteOptimized,
}: StepStopsProps) {
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<AddressSuggestion[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const speechSupported = useSpeechSupported();
  const [isListening, setIsListening] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [isBatchModalOpen, setIsBatchModalOpen] = useState(false);
  const [isOptimizing, setIsOptimizing] = useState(false);
  const [optimizeError, setOptimizeError] = useState<string | null>(null);
  const [missingNumberDrafts, setMissingNumberDrafts] = useState<
    Record<string, string>
  >({});

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignora erro ao encerrar reconhecimento
      }
    };
  }, []);

  function handleQueryChange(nextQuery: string) {
    setQuery(nextQuery);
    if (nextQuery.trim().length < 3) {
      setSuggestions([]);
      setSearchError(null);
    }
  }

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 3) {
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setIsSearching(true);
      setSearchError(null);
      try {
        const params = new URLSearchParams({
          text: trimmed,
          lat: String(origin.lat),
          lon: String(origin.lon),
        });
        const res = await fetch(`/api/autocomplete?${params.toString()}`, {
          signal: controller.signal,
        });
        const data = (await res.json()) as AutocompleteResponse;
        if (!res.ok) {
          setSearchError(
            data.error || "Não foi possível buscar endereços agora."
          );
          setSuggestions([]);
        } else {
          setSuggestions(data.suggestions ?? []);
        }
      } catch (err) {
        if ((err as Error)?.name !== "AbortError") {
          setSearchError("Sem internet para buscar sugestões agora.");
          setSuggestions([]);
        }
      } finally {
        setIsSearching(false);
      }
    }, 350);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, origin.lat, origin.lon]);

  function handleVoiceToggle() {
    if (isListening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignora
      }
      setIsListening(false);
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;

    setVoiceError(null);
    const recognition = new Ctor();
    recognition.lang = "pt-BR";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript?.trim();
      if (transcript) {
        setQuery(transcript);
      }
    };
    recognition.onerror = () => {
      setVoiceError(
        "Não entendi o áudio. Tente falar mais perto do celular ou digite o endereço."
      );
      setIsListening(false);
    };
    recognition.onend = () => {
      setIsListening(false);
    };

    recognitionRef.current = recognition;
    try {
      setIsListening(true);
      recognition.start();
    } catch {
      setIsListening(false);
      setVoiceError("Não foi possível ligar o microfone agora.");
    }
  }

  function handleSelectSuggestion(item: AddressSuggestion) {
    const finalFormatted = preserveHouseNumber(
      query,
      item.label,
      item.housenumber,
      item.street
    );

    onAddStop({
      id: generateId(),
      rawInput: query.trim() || finalFormatted,
      formatted: finalFormatted,
      lat: item.lat,
      lon: item.lon,
    });

    setQuery("");
    setSuggestions([]);
    setSearchError(null);
    setOptimizeError(null);
  }

  function handleApplyHouseNumber(stop: RouteStop) {
    const draft = (missingNumberDrafts[stop.id] ?? "").trim();
    if (!draft) return;
    const updated = preserveHouseNumber(
      `${stop.formatted}, ${draft}`,
      stop.formatted,
      draft
    );
    onUpdateStopAddress(stop.id, updated, `${stop.rawInput}, ${draft}`);
    setMissingNumberDrafts((prev) => {
      const next = { ...prev };
      delete next[stop.id];
      return next;
    });
  }

  async function handleOptimizeRoute() {
    const pendingStops = stops.filter((s) => !s.completed);
    const stopsToOptimize = pendingStops.length > 0 ? pendingStops : stops;
    if (stopsToOptimize.length === 0) return;

    setIsOptimizing(true);
    setOptimizeError(null);

    try {
      const res = await fetch("/api/optimize-route", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          origin,
          returnToOrigin,
          stops: stopsToOptimize,
        }),
      });

      const data = (await res.json()) as OptimizeRouteResponse;
      if (!res.ok || !Array.isArray(data.orderedStops)) {
        setOptimizeError(
          data.error ||
            "Não conseguimos calcular seu roteiro agora. Tente novamente."
        );
        return;
      }

      onRouteOptimized(data.orderedStops, {
        totalDistanceKm: data.totalDistanceKm,
        totalTimeMin: data.totalTimeMin,
        usedFallback: data.usedFallback,
      });
    } catch {
      setOptimizeError(
        "Falha na conexão ao calcular a rota. Tente tocar no botão novamente."
      );
    } finally {
      setIsOptimizing(false);
    }
  }

  const totalCount = stops.length;
  const stopsLabel = totalCount === 1 ? "1 parada" : `${totalCount} paradas`;

  return (
    <section aria-labelledby="step-stops-title" className="space-y-4 pb-36">
      <div className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 shadow-sm">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
            Saindo de
          </p>
          <p className="truncate text-sm font-bold text-slate-900">
            {origin.label}
          </p>
        </div>
        <button
          type="button"
          onClick={onChangeOriginClick}
          className="min-h-[44px] shrink-0 rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm font-bold text-slate-800 active:scale-[0.98]"
        >
          Trocar
        </button>
      </div>

      <div>
        <h1
          id="step-stops-title"
          className="text-2xl font-extrabold tracking-tight text-slate-900"
        >
          Quais são as entregas de hoje?
        </h1>
        <p className="mt-1 text-base text-slate-600">
          Digite a rua com o número ou cole uma lista do WhatsApp.
        </p>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <label
          htmlFor="stop-search-input"
          className="block text-base font-bold text-slate-900"
        >
          Adicionar entrega (1 por vez)
        </label>

        <div className="mt-2 flex items-center gap-2">
          <div className="relative flex-1">
            <input
              ref={searchInputRef}
              id="stop-search-input"
              type="text"
              value={query}
              onChange={(e) => handleQueryChange(e.target.value)}
              placeholder="Digite a rua e o número..."
              autoComplete="off"
              className="min-h-[56px] w-full rounded-2xl border-2 border-slate-300 bg-slate-50 px-3.5 pr-10 text-base text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:bg-white focus:outline-none"
            />
            {isSearching && (
              <Loader2
                className="absolute right-3 top-1/2 h-5 w-5 -translate-y-1/2 animate-spin text-emerald-600"
                aria-hidden="true"
              />
            )}
          </div>

          {speechSupported && (
            <button
              type="button"
              onClick={handleVoiceToggle}
              aria-label={
                isListening ? "Parar ditado por voz" : "Falar endereço por voz"
              }
              title="Falar rua e número"
              className={`flex min-h-[56px] min-w-[56px] shrink-0 items-center justify-center rounded-2xl transition active:scale-[0.98] ${
                isListening
                  ? "animate-pulse bg-red-600 text-white shadow-md"
                  : "border-2 border-slate-300 bg-slate-100 text-slate-800 hover:bg-slate-200"
              }`}
            >
              {isListening ? (
                <MicOff className="h-6 w-6" aria-hidden="true" />
              ) : (
                <Mic className="h-6 w-6" aria-hidden="true" />
              )}
            </button>
          )}
        </div>

        {isListening && (
          <div
            role="status"
            className="mt-2.5 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-extrabold text-red-700"
          >
            <span className="h-2.5 w-2.5 animate-ping rounded-full bg-red-600" />
            Ouvindo... fale a rua e o número
          </div>
        )}

        {voiceError && (
          <p className="mt-2 text-sm font-medium text-amber-800">{voiceError}</p>
        )}

        {searchError && (
          <p className="mt-2 text-sm font-medium text-red-600">{searchError}</p>
        )}

        {suggestions.length > 0 && (
          <div className="mt-3 space-y-2">
            <p className="text-sm font-bold text-emerald-800">
              Toque no endereço certo para adicionar:
            </p>
            <ul
              className="space-y-2"
              role="listbox"
              aria-label="Sugestões de entrega"
            >
              {suggestions.map((item) => {
                const previewLabel = preserveHouseNumber(
                  query,
                  item.label,
                  item.housenumber,
                  item.street
                );
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => handleSelectSuggestion(item)}
                      className="flex min-h-[56px] w-full items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-left text-base font-semibold text-slate-900 transition hover:border-emerald-500 hover:bg-emerald-50 active:scale-[0.98]"
                    >
                      <MapPin
                        className="h-5 w-5 shrink-0 text-emerald-600"
                        aria-hidden="true"
                      />
                      <span>{previewLabel}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        <button
          type="button"
          onClick={() => setIsBatchModalOpen(true)}
          className="mt-3 flex min-h-[56px] w-full items-center justify-center gap-2 rounded-2xl border-2 border-slate-300 bg-slate-50 px-4 text-base font-extrabold text-slate-800 transition hover:bg-slate-100 active:scale-[0.98]"
        >
          <ClipboardPaste className="h-5 w-5 text-emerald-700" aria-hidden="true" />
          Colar vários do WhatsApp
        </button>
      </div>

      {stops.length === 0 ? (
        <div className="rounded-2xl border-2 border-dashed border-slate-300 bg-white p-6 text-center">
          <PackageCheck
            className="mx-auto h-10 w-10 text-slate-400"
            aria-hidden="true"
          />
          <p className="mt-2 text-lg font-bold text-slate-800">
            Nenhuma entrega adicionada ainda
          </p>
          <p className="mt-1 text-base text-slate-600">
            Digite um endereço lá em cima ou toque em{" "}
            <strong>Colar vários do WhatsApp</strong>.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-base font-extrabold uppercase tracking-wide text-slate-700">
              Lista de entregas ({totalCount})
            </h2>
          </div>

          {stops.map((stop, index) => {
            const hasHouseNum = Boolean(extractHouseNumber(stop.formatted));
            return (
              <div
                key={stop.id}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <span className="inline-block rounded-lg bg-slate-100 px-2.5 py-0.5 text-xs font-extrabold text-slate-700">
                      Entrega {index + 1}
                    </span>
                    <p className="mt-1.5 text-lg font-bold leading-snug text-slate-900">
                      {stop.formatted}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemoveStop(stop.id)}
                    aria-label={`Remover ${stop.formatted}`}
                    className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-red-200 bg-red-50 text-red-600 transition hover:bg-red-100 active:scale-[0.98]"
                  >
                    <Trash2 className="h-5 w-5" aria-hidden="true" />
                  </button>
                </div>

                {!hasHouseNum && (
                  <div className="mt-2.5 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-2">
                    <input
                      type="text"
                      inputMode="numeric"
                      value={missingNumberDrafts[stop.id] ?? ""}
                      onChange={(e) =>
                        setMissingNumberDrafts((prev) => ({
                          ...prev,
                          [stop.id]: e.target.value,
                        }))
                      }
                      placeholder="Faltou o nº da casa?"
                      aria-label={`Número da casa para ${stop.formatted}`}
                      className="min-h-[44px] flex-1 rounded-lg border border-amber-300 bg-white px-3 text-base text-slate-900 focus:border-emerald-600 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => handleApplyHouseNumber(stop)}
                      className="min-h-[44px] rounded-lg bg-amber-500 px-3 text-sm font-extrabold text-slate-950 active:scale-[0.98]"
                    >
                      Incluir nº
                    </button>
                  </div>
                )}

                <input
                  type="text"
                  value={stop.note ?? ""}
                  onChange={(e) => onUpdateStopNote(stop.id, e.target.value)}
                  placeholder="Ex: Casa azul, falar com Maria"
                  aria-label={`Observação para ${stop.formatted}`}
                  className="mt-3 min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-base text-slate-800 placeholder:text-slate-400 focus:border-emerald-600 focus:bg-white focus:outline-none"
                />
              </div>
            );
          })}
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
        <button
          type="button"
          role="switch"
          aria-checked={returnToOrigin}
          onClick={() => onToggleReturnToOrigin(!returnToOrigin)}
          className="flex min-h-[48px] w-full items-center justify-between gap-3 text-left"
        >
          <span className="text-base font-bold text-slate-900">
            Voltar para o ponto de saída no final
          </span>
          <span
            aria-hidden="true"
            className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-full transition-colors ${
              returnToOrigin ? "bg-emerald-600" : "bg-slate-300"
            }`}
          >
            <span
              className={`inline-block h-6 w-6 transform rounded-full bg-white shadow transition-transform ${
                returnToOrigin ? "translate-x-7" : "translate-x-1"
              }`}
            />
          </span>
        </button>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white/95 p-3 backdrop-blur-sm">
        <div className="mx-auto max-w-md space-y-2">
          {optimizeError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-bold text-red-800"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0"
                aria-hidden="true"
              />
              <span>{optimizeError}</span>
            </div>
          )}

          <button
            type="button"
            disabled={totalCount === 0 || isOptimizing}
            onClick={handleOptimizeRoute}
            className="flex min-h-[60px] w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-4 text-lg font-extrabold text-white shadow-md transition hover:bg-emerald-700 active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
          >
            {isOptimizing ? (
              <>
                <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" />
                Calculando o caminho mais curto...
              </>
            ) : (
              <>
                <RouteIcon className="h-6 w-6 shrink-0" aria-hidden="true" />
                <span>MONTAR MEU ROTEIRO ({stopsLabel})</span>
              </>
            )}
          </button>
        </div>
      </div>

      <BatchPasteModal
        isOpen={isBatchModalOpen}
        origin={origin}
        onClose={() => setIsBatchModalOpen(false)}
        onAddStops={onAddStopsBatch}
        onUseMainSearch={(text) => {
          setQuery(text);
          window.setTimeout(() => searchInputRef.current?.focus(), 80);
        }}
      />
    </section>
  );
}
