"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  ClipboardPaste,
  Clock,
  Info,
  Loader2,
  MapPin,
  Mic,
  MicOff,
  PackageCheck,
  Plus,
  Route as RouteIcon,
  Trash2,
  X,
} from "lucide-react";
import { BatchPasteModal } from "@/components/BatchPasteModal";
import {
  extractHouseNumber,
  isDuplicateStop,
  preserveHouseNumber,
  splitAddressAndNote,
} from "@/lib/addressUtils";
import { BADGE, BTN, INPUT, SEGMENTED, SURFACE, TEXT } from "@/lib/uiTokens";
import {
  getCachedAutocomplete,
  getMatchingRecentStops,
  recordRecentStop,
  setCachedAutocomplete,
} from "@/lib/geocodeCache";
import { resolveEffectiveStartPoint } from "@/lib/reoptimizeHelper";
import { attachEstimatedLegs } from "@/lib/routeFallback";
import type {
  AddressSuggestion,
  AutocompleteResponse,
  GeocodeBatchResponse,
  OptimizeRouteResponse,
  OrderMode,
  OriginPoint,
  RouteStop,
  RouteSummary,
} from "@/types/route";

interface StepStopsProps {
  origin: OriginPoint;
  stops: RouteStop[];
  orderMode: OrderMode;
  returnToOrigin: boolean;
  onChangeOriginClick: () => void;
  onChangeOrderMode: (mode: OrderMode) => void;
  onAddStop: (stop: Omit<RouteStop, "sequenceNumber">) => void;
  onAddStopsBatch: (stops: Array<Omit<RouteStop, "sequenceNumber">>) => void;
  onRemoveStop: (id: string) => void;
  onRestoreStop: (stop: RouteStop, index: number) => void;
  onMoveStop: (id: string, direction: "up" | "down") => void;
  onUpdateStopNote: (id: string, note: string) => void;
  onUpdateStopAddress: (
    id: string,
    formatted: string,
    rawInput?: string,
    coords?: { lat: number; lon: number; approximatePosition?: boolean }
  ) => void;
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
  orderMode,
  returnToOrigin,
  onChangeOriginClick,
  onChangeOrderMode,
  onAddStop,
  onAddStopsBatch,
  onRemoveStop,
  onRestoreStop,
  onMoveStop,
  onUpdateStopNote,
  onUpdateStopAddress,
  onToggleReturnToOrigin,
  onRouteOptimized,
}: StepStopsProps) {
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<AddressSuggestion[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [duplicateNotice, setDuplicateNotice] = useState<string | null>(null);
  const speechSupported = useSpeechSupported();
  const [isListening, setIsListening] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [isBatchModalOpen, setIsBatchModalOpen] = useState(false);
  const [isOptimizing, setIsOptimizing] = useState(false);
  const [optimizeError, setOptimizeError] = useState<string | null>(null);
  const [missingNumberDrafts, setMissingNumberDrafts] = useState<
    Record<string, string>
  >({});
  const [regeocodingStopId, setRegeocodingStopId] = useState<string | null>(
    null
  );
  const [expandedNotes, setExpandedNotes] = useState<Record<string, boolean>>(
    {}
  );
  const [removedStopToast, setRemovedStopToast] = useState<{
    stop: RouteStop;
    index: number;
  } | null>(null);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const undoTimerRef = useRef<number | null>(null);

  const matchingRecents = useMemo(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) return [];
    return getMatchingRecentStops(trimmed).filter(
      (rec) => !isDuplicateStop(stops, rec)
    );
  }, [query, stops]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignora erro ao encerrar reconhecimento
      }
      if (undoTimerRef.current !== null) {
        window.clearTimeout(undoTimerRef.current);
      }
    };
  }, []);

  function handleQueryChange(nextQuery: string) {
    setQuery(nextQuery);
    setDuplicateNotice(null);
    if (nextQuery.trim().length < 3) {
      setSuggestions([]);
      setSearchError(null);
      setHasSearched(false);
    }
  }

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 3) {
      return;
    }

    const { cleanAddress } = splitAddressAndNote(trimmed);
    const searchQuery = cleanAddress.length >= 3 ? cleanAddress : trimmed;

    const cached = getCachedAutocomplete(searchQuery, origin, origin.label);
    if (cached) {
      const timer = window.setTimeout(() => {
        setSuggestions(cached);
        setSearchError(null);
        setHasSearched(true);
      }, 0);
      return () => window.clearTimeout(timer);
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setIsSearching(true);
      setSearchError(null);
      try {
        const params = new URLSearchParams({
          text: searchQuery,
          lat: String(origin.lat),
          lon: String(origin.lon),
          originLabel: origin.label,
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
          setHasSearched(false);
        } else {
          const list = data.suggestions ?? [];
          setSuggestions(list);
          setHasSearched(true);
          if (list.length > 0) {
            setCachedAutocomplete(searchQuery, origin, list, origin.label);
          }
        }
      } catch (err) {
        if ((err as Error)?.name !== "AbortError") {
          setSearchError("Sem internet para buscar sugestões no momento.");
          setSuggestions([]);
          setHasSearched(false);
        }
      } finally {
        setIsSearching(false);
      }
    }, 350);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, origin]);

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
        handleQueryChange(transcript);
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
    const { cleanAddress, extractedNote } = splitAddressAndNote(query);
    const finalFormatted = preserveHouseNumber(
      cleanAddress || query,
      item.label,
      item.housenumber,
      item.street
    );
    const userHadNum = Boolean(
      extractHouseNumber(cleanAddress || query, item.street)
    );
    const approximatePosition = userHadNum && !item.housenumber;

    if (
      isDuplicateStop(stops, {
        formatted: finalFormatted,
        lat: item.lat,
        lon: item.lon,
      })
    ) {
      setDuplicateNotice("Esse endereço já está na sua lista.");
      handleQueryChange("");
      return;
    }

    const newStop = {
      id: generateId(),
      rawInput: cleanAddress || query.trim() || finalFormatted,
      formatted: finalFormatted,
      lat: item.lat,
      lon: item.lon,
      note: extractedNote,
      approximatePosition,
    };

    onAddStop(newStop);
    recordRecentStop(newStop);
    handleQueryChange("");
    setOptimizeError(null);
  }

  function handlePickRecent(recent: (typeof matchingRecents)[number]) {
    if (isDuplicateStop(stops, recent)) {
      setDuplicateNotice("Esse endereço já está na sua lista.");
      handleQueryChange("");
      return;
    }
    onAddStop({
      id: generateId(),
      rawInput: recent.rawInput,
      formatted: recent.formatted,
      lat: recent.lat,
      lon: recent.lon,
      approximatePosition: recent.approximatePosition,
    });
    handleQueryChange("");
    setOptimizeError(null);
  }

  function handleRemoveWithUndo(stop: RouteStop, index: number) {
    onRemoveStop(stop.id);
    setRemovedStopToast({ stop, index });

    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
    }
    undoTimerRef.current = window.setTimeout(() => {
      setRemovedStopToast(null);
      undoTimerRef.current = null;
    }, 5000);
  }

  function handleUndoRemove() {
    if (!removedStopToast) return;
    onRestoreStop(removedStopToast.stop, removedStopToast.index);
    setRemovedStopToast(null);
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
  }

  async function handleApplyHouseNumber(stop: RouteStop) {
    const draft = (missingNumberDrafts[stop.id] ?? "").trim();
    if (!draft) return;

    const queryWithNumber = `${stop.formatted}, ${draft}`;
    const fallbackText = preserveHouseNumber(
      queryWithNumber,
      stop.formatted,
      draft
    );

    setRegeocodingStopId(stop.id);
    try {
      const res = await fetch("/api/geocode-batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lines: [queryWithNumber],
          biasLat: origin.lat,
          biasLon: origin.lon,
          originLabel: origin.label,
        }),
      });
      const data = (await res.json()) as GeocodeBatchResponse;
      const matched = res.ok ? data.found?.[0] : undefined;
      if (matched) {
        onUpdateStopAddress(
          stop.id,
          preserveHouseNumber(queryWithNumber, matched.formatted, draft),
          `${stop.rawInput}, ${draft}`,
          {
            lat: matched.lat,
            lon: matched.lon,
            approximatePosition: Boolean(matched.approximatePosition),
          }
        );
      } else {
        onUpdateStopAddress(stop.id, fallbackText, `${stop.rawInput}, ${draft}`);
      }
    } catch {
      onUpdateStopAddress(stop.id, fallbackText, `${stop.rawInput}, ${draft}`);
    } finally {
      setRegeocodingStopId(null);
      setMissingNumberDrafts((prev) => {
        const next = { ...prev };
        delete next[stop.id];
        return next;
      });
    }
  }

  async function handleOptimizeRoute() {
    const pendingStops = stops.filter((s) => !s.completed);
    const stopsToOptimize = pendingStops.length > 0 ? pendingStops : stops;
    if (stopsToOptimize.length === 0) return;

    setIsOptimizing(true);
    setOptimizeError(null);

    try {
      const { startPoint, returnDestination } =
        await resolveEffectiveStartPoint(origin, stops);
      const isManual = orderMode === "manual" && stopsToOptimize.length > 1;

      try {
        const res = await fetch("/api/optimize-route", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            origin: startPoint,
            returnToOrigin,
            returnDestination,
            preserveOrder: isManual,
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
          returnLegDistanceKm: data.returnLegDistanceKm,
          returnLegDurationMin: data.returnLegDurationMin,
          optimizationSource: data.optimizationSource,
        });
      } catch {
        if (isManual) {
          const manualFallback = attachEstimatedLegs(
            startPoint,
            stopsToOptimize,
            returnToOrigin,
            returnDestination
          );
          onRouteOptimized(manualFallback.orderedStops, {
            totalDistanceKm: manualFallback.totalDistanceKm,
            totalTimeMin: manualFallback.totalTimeMin,
            usedFallback: true,
            returnLegDistanceKm: manualFallback.returnLegDistanceKm,
            returnLegDurationMin: manualFallback.returnLegDurationMin,
            optimizationSource: "manual",
          });
          return;
        }
        setOptimizeError(
          "Falha na conexão ao calcular a rota. Tente tocar no botão novamente."
        );
      }
    } finally {
      setIsOptimizing(false);
    }
  }

  const totalCount = stops.length;
  const deliveriesLabel =
    totalCount === 1 ? "1 entrega" : `${totalCount} entregas`;
  const showEmptySearch =
    hasSearched &&
    !isSearching &&
    !searchError &&
    suggestions.length === 0 &&
    matchingRecents.length === 0 &&
    query.trim().length >= 3;

  return (
    <section aria-labelledby="step-stops-title" className="space-y-4 pb-36">
      <div className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Saindo de
          </p>
          <p className="truncate text-sm font-bold text-slate-900 dark:text-slate-50">
            {origin.label}
          </p>
        </div>
        <button
          type="button"
          onClick={onChangeOriginClick}
          className="min-h-[44px] shrink-0 rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm font-bold text-slate-800 active:scale-[0.98] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
        >
          Trocar
        </button>
      </div>

      <div>
        <h1 id="step-stops-title" className={TEXT.screenTitle}>
          Quais são as entregas de hoje?
        </h1>
        <p className={TEXT.screenSubtitle}>
          Digite a rua com o número ou cole uma lista do WhatsApp.
        </p>
      </div>

      <div className={SURFACE.card}>
        <label
          htmlFor="stop-search-input"
          className="block text-base font-bold text-slate-900 dark:text-slate-50"
        >
          Adicionar entregas
        </label>

        <div className="mt-2 flex items-center gap-2">
          <div className="relative flex-1">
            <input
              ref={searchInputRef}
              id="stop-search-input"
              type="text"
              value={query}
              onChange={(e) => handleQueryChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && suggestions.length > 0) {
                  e.preventDefault();
                  handleSelectSuggestion(suggestions[0]);
                }
              }}
              aria-describedby="stop-search-hint"
              placeholder="Digite a rua e o número..."
              autoComplete="off"
              className="min-h-[56px] w-full rounded-2xl border-2 border-slate-300 bg-slate-50 pl-3.5 pr-12 text-base text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-50 dark:placeholder:text-slate-400 dark:focus:border-emerald-500 dark:focus:bg-slate-800"
            />
            {isSearching ? (
              <Loader2
                className="absolute right-3 top-1/2 h-5 w-5 -translate-y-1/2 animate-spin text-emerald-600 dark:text-emerald-400"
                aria-hidden="true"
              />
            ) : query.length > 0 ? (
              <button
                type="button"
                onClick={() => handleQueryChange("")}
                aria-label="Limpar endereço digitado"
                className="absolute right-1.5 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full text-slate-500 hover:bg-slate-200 hover:text-slate-800 active:scale-[0.95] dark:text-slate-300 dark:hover:bg-slate-700"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            ) : null}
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
                  : "border-2 border-slate-300 bg-slate-100 text-slate-800 hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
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
        <p
          id="stop-search-hint"
          className="mt-1.5 text-xs text-slate-500 dark:text-slate-400"
        >
          Digite rua e número (ou CEP) e toque na opção correta para incluir.
        </p>

        {isListening && (
          <div
            role="status"
            className="mt-2.5 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-extrabold text-red-700 dark:border-red-900 dark:bg-red-950/60 dark:text-red-200"
          >
            <span className="h-2.5 w-2.5 animate-ping rounded-full bg-red-600" />
            Ouvindo... fale a rua e o número
          </div>
        )}

        {voiceError && (
          <p className="mt-2 text-sm font-medium text-amber-800 dark:text-amber-300">
            {voiceError}
          </p>
        )}

        {duplicateNotice && (
          <p
            role="status"
            aria-live="polite"
            className="mt-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm font-bold text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200"
          >
            {duplicateNotice}
          </p>
        )}

        {searchError && (
          <p
            role="alert"
            className="mt-2 text-sm font-medium text-red-600 dark:text-red-400"
          >
            {searchError}
          </p>
        )}

        {matchingRecents.length > 0 && (
          <div className="mt-3 space-y-1.5">
            <p className="text-xs font-extrabold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Endereços recentes (toque rápido)
            </p>
            <div className="space-y-1.5">
              {matchingRecents.map((rec) => (
                <button
                  key={rec.formatted}
                  type="button"
                  onClick={() => handlePickRecent(rec)}
                  className="flex min-h-[48px] w-full items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-left text-sm font-bold text-emerald-950 active:scale-[0.98] dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
                >
                  <Clock className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  <span className="truncate">{rec.formatted}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {showEmptySearch && (
          <div
            role="status"
            aria-live="polite"
            className="mt-3 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-100"
          >
            <p className="font-bold">Nenhum endereço encontrado</p>
            <p className="mt-0.5">
              Tente escrever o nome da rua completo junto com a cidade.
            </p>
          </div>
        )}

        {suggestions.length > 0 && (
          <div className="mt-3 space-y-2">
            <p className="text-sm font-bold text-emerald-800 dark:text-emerald-300">
              Toque no endereço certo para adicionar:
            </p>
            <ul
              className="space-y-2"
              role="listbox"
              aria-label="Sugestões de entrega"
            >
              {suggestions.map((item) => {
                const { cleanAddress } = splitAddressAndNote(query);
                const previewLabel = preserveHouseNumber(
                  cleanAddress || query,
                  item.label,
                  item.housenumber,
                  item.street
                );
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => handleSelectSuggestion(item)}
                      className="flex min-h-[56px] w-full items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-left text-base font-semibold text-slate-900 transition hover:border-emerald-500 hover:bg-emerald-50 active:scale-[0.98] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:border-emerald-500 dark:hover:bg-emerald-950/60"
                    >
                      <MapPin
                        className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400"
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

        <div className="my-3 flex items-center gap-3">
          <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
          <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
            ou adicione vários de uma vez
          </span>
          <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
        </div>

        <button
          type="button"
          onClick={() => setIsBatchModalOpen(true)}
          className={BTN.secondary}
        >
          <ClipboardPaste className="h-5 w-5 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
          Colar vários do WhatsApp
        </button>
      </div>

      {stops.length === 0 ? (
        <div className="rounded-2xl border-2 border-dashed border-slate-300 bg-white p-6 text-center dark:border-slate-700 dark:bg-slate-900">
          <PackageCheck
            className="mx-auto h-10 w-10 text-slate-400 dark:text-slate-500"
            aria-hidden="true"
          />
          <p className="mt-2 text-lg font-bold text-slate-800 dark:text-slate-100">
            Nenhuma entrega adicionada ainda
          </p>
          <p className="mt-1 text-base text-slate-600 dark:text-slate-300">
            Digite um endereço lá em cima ou toque em{" "}
            <strong>Colar vários do WhatsApp</strong>.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {totalCount > 1 && (
            <div className={SURFACE.cardCompact}>
              <p className={`px-1 pb-1.5 ${TEXT.overline}`}>
                Como ordenar suas entregas?
              </p>
              <div
                role="group"
                aria-label="Modo de ordenação das paradas"
                className={SEGMENTED.track}
              >
                <button
                  type="button"
                  aria-pressed={orderMode === "auto"}
                  onClick={() => onChangeOrderMode("auto")}
                  className={`min-h-[42px] px-2 text-xs font-extrabold transition active:scale-[0.98] sm:text-sm ${
                    orderMode === "auto"
                      ? SEGMENTED.activeEmerald
                      : SEGMENTED.inactive
                  }`}
                >
                  Ordem automática
                </button>
                <button
                  type="button"
                  aria-pressed={orderMode === "manual"}
                  onClick={() => onChangeOrderMode("manual")}
                  className={`min-h-[42px] px-2 text-xs font-extrabold transition active:scale-[0.98] sm:text-sm ${
                    orderMode === "manual"
                      ? SEGMENTED.activeEmerald
                      : SEGMENTED.inactive
                  }`}
                >
                  Manter minha ordem
                </button>
              </div>
              <p className="px-1 pt-2 text-xs font-medium text-slate-600 dark:text-slate-300">
                {orderMode === "auto"
                  ? "Calculamos automaticamente o caminho mais rápido pelas ruas."
                  : "Seguimos exatamente a sequência que você montar nas setas ↑↓."}
              </p>
            </div>
          )}

          <div className="flex items-center justify-between px-1">
            <h2 className="text-base font-extrabold uppercase tracking-wide text-slate-700 dark:text-slate-300">
              Lista de entregas ({totalCount})
            </h2>
          </div>

          {stops.map((stop, index) => {
            const hasHouseNum = Boolean(extractHouseNumber(stop.formatted));
            const noteInputId = `stop-note-${stop.id}`;
            const hasNoteText = Boolean(stop.note && stop.note.length > 0);
            const showNoteField = hasNoteText || Boolean(expandedNotes[stop.id]);

            return (
              <div key={stop.id} className={SURFACE.card}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <span className={`inline-block ${BADGE.pillNeutral}`}>
                      Entrega {index + 1}
                    </span>
                    <p className="mt-1.5 text-lg font-bold leading-snug text-slate-900 dark:text-slate-50">
                      {stop.formatted}
                    </p>
                    {stop.approximatePosition && (
                      <p className="mt-1 flex items-center gap-1 text-xs font-semibold text-slate-500 dark:text-slate-400">
                        <Info className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        Posição aproximada na via (nº exato garantido no GPS)
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {orderMode === "manual" && totalCount > 1 && (
                      <div className="flex flex-col gap-1">
                        <button
                          type="button"
                          disabled={index === 0}
                          onClick={() => onMoveStop(stop.id, "up")}
                          aria-label={`Subir ${stop.formatted}`}
                          className={BTN.iconSquare}
                        >
                          <ArrowUp className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={index === totalCount - 1}
                          onClick={() => onMoveStop(stop.id, "down")}
                          aria-label={`Descer ${stop.formatted}`}
                          className={BTN.iconSquare}
                        >
                          <ArrowDown className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => handleRemoveWithUndo(stop, index)}
                      aria-label={`Remover ${stop.formatted}`}
                      className={BTN.destructiveIcon}
                    >
                      <Trash2 className="h-5 w-5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {!hasHouseNum && (
                  <div className="mt-2.5 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-2 dark:border-amber-800 dark:bg-amber-950/50">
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
                      className="min-h-[44px] flex-1 rounded-lg border border-amber-300 bg-white px-3 text-base text-slate-900 focus:border-emerald-600 focus:outline-none dark:border-amber-700 dark:bg-slate-900 dark:text-slate-50"
                    />
                    <button
                      type="button"
                      disabled={regeocodingStopId === stop.id}
                      onClick={() => handleApplyHouseNumber(stop)}
                      className="flex min-h-[44px] items-center justify-center gap-1 rounded-lg bg-amber-500 px-3 text-sm font-extrabold text-slate-950 active:scale-[0.98] disabled:opacity-70"
                    >
                      {regeocodingStopId === stop.id ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : null}
                      Incluir nº
                    </button>
                  </div>
                )}

                {showNoteField ? (
                  <div className="mt-3">
                    <label
                      htmlFor={noteInputId}
                      className={`block ${TEXT.overline}`}
                    >
                      Observação (opcional)
                    </label>
                    <input
                      id={noteInputId}
                      type="text"
                      value={stop.note ?? ""}
                      onChange={(e) => onUpdateStopNote(stop.id, e.target.value)}
                      placeholder="Ex: Casa azul, falar com Maria"
                      className={`mt-1 ${INPUT.field}`}
                    />
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setExpandedNotes((prev) => ({
                        ...prev,
                        [stop.id]: true,
                      }));
                      window.setTimeout(() => {
                        document.getElementById(noteInputId)?.focus();
                      }, 40);
                    }}
                    className={`mt-2.5 ${BTN.tertiary}`}
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Adicionar observação
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {totalCount > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            role="switch"
            aria-checked={returnToOrigin}
            onClick={() => onToggleReturnToOrigin(!returnToOrigin)}
            className="flex min-h-[48px] w-full items-center justify-between gap-3 text-left"
          >
            <span className="text-base font-bold text-slate-900 dark:text-slate-50">
              Voltar para o ponto de saída no final
            </span>
            <span
              aria-hidden="true"
              className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-full transition-colors ${
                returnToOrigin
                  ? "bg-emerald-600"
                  : "bg-slate-300 dark:bg-slate-700"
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
      )}

      {removedStopToast && (
        <div className="fixed inset-x-0 bottom-24 z-30 px-3">
          <div role="status" aria-live="polite" className={SURFACE.toast}>
            <p className="min-w-0 truncate text-sm font-semibold">
              Entrega removida
            </p>
            <button
              type="button"
              onClick={handleUndoRemove}
              className="min-h-[44px] shrink-0 rounded-xl bg-amber-500 px-4 text-sm font-extrabold text-slate-950 active:scale-[0.98]"
            >
              Desfazer
            </button>
          </div>
        </div>
      )}

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white/95 p-3 shadow-[0_-8px_24px_rgba(15,23,42,0.08)] backdrop-blur-sm dark:border-slate-800 dark:bg-slate-900/95 dark:shadow-[0_-8px_24px_rgba(0,0,0,0.45)]">
        <div className="mx-auto max-w-md space-y-2">
          {optimizeError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-bold text-red-800 dark:border-red-900 dark:bg-red-950/60 dark:text-red-200"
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
            className={BTN.primaryEmerald}
          >
            {isOptimizing ? (
              <>
                <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" />
                Calculando o caminho mais curto...
              </>
            ) : (
              <>
                <RouteIcon className="h-6 w-6 shrink-0" aria-hidden="true" />
                <span>
                  {totalCount === 0
                    ? "Adicione pelo menos 1 entrega acima"
                    : orderMode === "manual" && totalCount > 1
                    ? `USAR MINHA ORDEM (${deliveriesLabel})`
                    : `OTIMIZAR MINHA ROTA (${deliveriesLabel})`}
                </span>
              </>
            )}
          </button>
        </div>
      </div>

      <BatchPasteModal
        isOpen={isBatchModalOpen}
        origin={origin}
        existingStops={stops}
        onClose={() => setIsBatchModalOpen(false)}
        onAddStops={(batch) => {
          for (const s of batch) {
            recordRecentStop(s);
          }
          onAddStopsBatch(batch);
        }}
        onUseMainSearch={(text) => {
          handleQueryChange(text);
          window.setTimeout(() => searchInputRef.current?.focus(), 80);
        }}
      />
    </section>
  );
}
