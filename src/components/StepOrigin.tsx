"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  BookmarkCheck,
  CheckCircle2,
  Loader2,
  LocateFixed,
  MapPin,
  Search,
  X,
} from "lucide-react";
import { preserveHouseNumber } from "@/lib/addressUtils";
import type {
  AddressSuggestion,
  AutocompleteResponse,
  OriginPoint,
  ReverseGeocodeResponse,
} from "@/types/route";

interface StepOriginProps {
  origin: OriginPoint | null;
  savedOrigin: OriginPoint | null;
  onSelectOrigin: (point: OriginPoint, saveAsDefault?: boolean) => void;
  onToggleSaveCurrentOrigin: (save: boolean) => void;
  onUseSavedOrigin: () => void;
  onContinue: () => void;
}

export function StepOrigin({
  origin,
  savedOrigin,
  onSelectOrigin,
  onToggleSaveCurrentOrigin,
  onUseSavedOrigin,
  onContinue,
}: StepOriginProps) {
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<AddressSuggestion[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [saveAsDefault, setSaveAsDefault] = useState(Boolean(savedOrigin));

  function handleQueryChange(nextQuery: string) {
    setQuery(nextQuery);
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

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setIsSearching(true);
      setSearchError(null);
      try {
        const params = new URLSearchParams({ text: trimmed });
        if (origin) {
          params.set("lat", String(origin.lat));
          params.set("lon", String(origin.lon));
        }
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
          setSuggestions(data.suggestions ?? []);
          setHasSearched(true);
        }
      } catch (err) {
        if ((err as Error)?.name !== "AbortError") {
          setSearchError("Sem conexão para buscar sugestões no momento.");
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

  function handleUseGps() {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      setGpsError(
        "Seu navegador não tem acesso ao GPS. Digite o endereço de saída logo abaixo."
      );
      return;
    }

    setGpsLoading(true);
    setGpsError(null);

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const lat = position.coords.latitude;
        const lon = position.coords.longitude;

        try {
          const res = await fetch(
            `/api/reverse-geocode?lat=${encodeURIComponent(
              String(lat)
            )}&lon=${encodeURIComponent(String(lon))}`
          );
          const data = (await res.json()) as ReverseGeocodeResponse;

          if (res.ok && data.label) {
            onSelectOrigin({ lat, lon, label: data.label }, saveAsDefault);
            handleQueryChange("");
          } else {
            onSelectOrigin(
              { lat, lon, label: "Minha localização atual (GPS)" },
              saveAsDefault
            );
          }
        } catch {
          onSelectOrigin(
            { lat, lon, label: "Minha localização atual (GPS)" },
            saveAsDefault
          );
        } finally {
          setGpsLoading(false);
        }
      },
      (err) => {
        setGpsLoading(false);
        if (err.code === err.PERMISSION_DENIED) {
          setGpsError(
            "A permissão de localização foi bloqueada. Sem problema: digite a rua de onde você vai sair no campo abaixo."
          );
        } else {
          setGpsError(
            "Não conseguimos pegar o sinal do GPS agora. Digite o endereço de saída no campo abaixo."
          );
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 12000,
        maximumAge: 60000,
      }
    );
  }

  function handlePickSuggestion(item: AddressSuggestion) {
    const finalLabel = preserveHouseNumber(
      query,
      item.label,
      item.housenumber,
      item.street
    );
    onSelectOrigin(
      {
        lat: item.lat,
        lon: item.lon,
        label: finalLabel,
      },
      saveAsDefault
    );
    handleQueryChange("");
    setGpsError(null);
  }

  function handleCheckboxChange(checked: boolean) {
    setSaveAsDefault(checked);
    onToggleSaveCurrentOrigin(checked);
  }

  const showEmptySearch =
    hasSearched &&
    !isSearching &&
    !searchError &&
    suggestions.length === 0 &&
    query.trim().length >= 3;

  return (
    <section aria-labelledby="step-origin-title" className="space-y-4">
      <div>
        <h1
          id="step-origin-title"
          className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-slate-50"
        >
          De onde você vai sair?
        </h1>
        <p className="mt-1 text-base text-slate-600 dark:text-slate-300">
          Informe seu ponto de partida para colocarmos a entrega mais perto no
          começo.
        </p>
      </div>

      {savedOrigin && (
        <div className="rounded-2xl border-2 border-emerald-200 bg-emerald-50 p-4 shadow-sm dark:border-emerald-800 dark:bg-emerald-950/50">
          <div className="flex items-start gap-2.5">
            <BookmarkCheck
              className="mt-0.5 h-6 w-6 shrink-0 text-emerald-700 dark:text-emerald-400"
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold uppercase tracking-wide text-emerald-800 dark:text-emerald-300">
                Ponto de saída salvo
              </p>
              <p className="mt-0.5 text-base font-bold text-slate-900 dark:text-slate-50">
                Sair de: {savedOrigin.label}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              onUseSavedOrigin();
              setSaveAsDefault(true);
            }}
            className="mt-3 flex min-h-[56px] w-full items-center justify-center rounded-2xl bg-emerald-600 px-4 text-base font-extrabold text-white shadow-sm transition active:scale-[0.98]"
          >
            Usar este
          </button>
        </div>
      )}

      <button
        type="button"
        disabled={gpsLoading}
        onClick={handleUseGps}
        className="flex min-h-[60px] w-full items-center justify-center gap-2.5 rounded-2xl bg-blue-600 px-4 py-3 text-lg font-extrabold text-white shadow-sm transition hover:bg-blue-700 active:scale-[0.98] disabled:opacity-70"
      >
        {gpsLoading ? (
          <>
            <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" />
            Buscando sua localização...
          </>
        ) : (
          <>
            <LocateFixed className="h-6 w-6 shrink-0" aria-hidden="true" />
            Usar onde estou agora (GPS)
          </>
        )}
      </button>

      {gpsError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-base text-amber-950 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-100"
        >
          <AlertTriangle
            className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400"
            aria-hidden="true"
          />
          <span>{gpsError}</span>
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <label
          htmlFor="origin-search-input"
          className="block text-base font-bold text-slate-900 dark:text-slate-50"
        >
          Ou digite seu endereço de saída
        </label>
        <div className="relative mt-2">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            id="origin-search-input"
            type="text"
            value={query}
            onChange={(e) => handleQueryChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && suggestions.length > 0) {
                e.preventDefault();
                handlePickSuggestion(suggestions[0]);
              }
            }}
            aria-describedby="origin-search-hint"
            placeholder="Ex: Rua das Flores, 100"
            autoComplete="off"
            className="min-h-[56px] w-full rounded-2xl border-2 border-slate-300 bg-slate-50 pl-11 pr-12 text-base text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-50 dark:placeholder:text-slate-400 dark:focus:border-emerald-500 dark:focus:bg-slate-800"
          />
          {isSearching ? (
            <Loader2
              className="absolute right-3.5 top-1/2 h-5 w-5 -translate-y-1/2 animate-spin text-emerald-600 dark:text-emerald-400"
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
        <p
          id="origin-search-hint"
          className="mt-1.5 text-xs text-slate-500 dark:text-slate-400"
        >
          Digite pelo menos 3 letras (ex.: rua e cidade) e escolha uma opção.
        </p>

        {searchError && (
          <p
            role="alert"
            className="mt-2 text-sm font-medium text-red-600 dark:text-red-400"
          >
            {searchError}
          </p>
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
              Toque em uma das opções abaixo para confirmar:
            </p>
            <ul className="space-y-2" role="listbox" aria-label="Sugestões de endereço">
              {suggestions.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => handlePickSuggestion(item)}
                    className="flex min-h-[56px] w-full items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-left text-base font-semibold text-slate-900 transition hover:border-emerald-500 hover:bg-emerald-50 active:scale-[0.98] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:border-emerald-500 dark:hover:bg-emerald-950/60"
                  >
                    <MapPin
                      className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400"
                      aria-hidden="true"
                    />
                    <span>{item.label}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        <label className="mt-4 flex min-h-[48px] cursor-pointer items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 dark:border-slate-700 dark:bg-slate-800">
          <input
            type="checkbox"
            checked={saveAsDefault}
            onChange={(e) => handleCheckboxChange(e.target.checked)}
            className="h-5 w-5 rounded border-slate-400 text-emerald-600 accent-emerald-600"
          />
          <span className="text-base font-semibold text-slate-800 dark:text-slate-100">
            Salvar como meu ponto de saída padrão
          </span>
        </label>
      </div>

      {origin && (
        <div className="flex items-start gap-3 rounded-2xl border-2 border-emerald-500 bg-white p-4 shadow-sm dark:bg-slate-900">
          <CheckCircle2
            className="mt-0.5 h-6 w-6 shrink-0 text-emerald-600 dark:text-emerald-400"
            aria-hidden="true"
          />
          <div className="min-w-0">
            <p className="text-sm font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
              Saída selecionada
            </p>
            <p className="mt-0.5 text-lg font-bold text-slate-900 dark:text-slate-50">
              {origin.label}
            </p>
          </div>
        </div>
      )}

      {!origin && query.trim().length > 0 && (
        <p className="px-1 text-center text-sm font-semibold text-amber-800 dark:text-amber-300">
          Para continuar, toque em uma das sugestões da lista acima ou use o GPS.
        </p>
      )}

      <button
        type="button"
        disabled={!origin}
        onClick={onContinue}
        className="flex min-h-[60px] w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-5 text-lg font-extrabold text-white shadow-sm transition hover:bg-emerald-700 active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500 dark:disabled:bg-slate-800 dark:disabled:text-slate-500"
      >
        <span>Continuar para Entregas</span>
        <ArrowRight className="h-6 w-6" aria-hidden="true" />
      </button>
    </section>
  );
}
