"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ClipboardPaste,
  Loader2,
  MapPin,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import {
  cleanBatchLines,
  isDuplicateStop,
  splitAddressAndNote,
} from "@/lib/addressUtils";
import { getCachedBatchItem, setCachedBatchItem } from "@/lib/geocodeCache";
import type {
  GeocodeBatchFarItem,
  GeocodeBatchFoundItem,
  GeocodeBatchResponse,
  OriginPoint,
  RouteStop,
} from "@/types/route";

interface BatchPasteModalProps {
  isOpen: boolean;
  origin: OriginPoint;
  existingStops: RouteStop[];
  onClose: () => void;
  onAddStops: (stops: Array<Omit<RouteStop, "sequenceNumber">>) => void;
  onUseMainSearch: (text: string) => void;
}

const MAX_BATCH_LIMIT = 50;
const CHUNK_SIZE = 10;

export function BatchPasteModal({
  isOpen,
  origin,
  existingStops,
  onClose,
  onAddStops,
  onUseMainSearch,
}: BatchPasteModalProps) {
  const [rawText, setRawText] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(
    null
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [addedCount, setAddedCount] = useState<number | null>(null);
  const [duplicateCount, setDuplicateCount] = useState(0);
  const [farAwayItems, setFarAwayItems] = useState<GeocodeBatchFarItem[]>([]);
  const [notFoundItems, setNotFoundItems] = useState<string[]>([]);
  const [retryingIdx, setRetryingIdx] = useState<number | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const detectedLines = useMemo(
    () => cleanBatchLines(rawText.split(/\r?\n/)),
    [rawText]
  );
  const detectedCount = detectedLines.length;
  const exceedsLimit = detectedCount > MAX_BATCH_LIMIT;

  useEffect(() => {
    if (!isOpen) return;
    const focusTimer = window.setTimeout(() => {
      textareaRef.current?.focus();
    }, 50);
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  function appendUniqueItems(
    foundItems: GeocodeBatchFoundItem[],
    runningList: Array<Pick<RouteStop, "formatted" | "lat" | "lon">>
  ): { added: number; skipped: number } {
    const uniqueToAdd: Array<Omit<RouteStop, "sequenceNumber">> = [];
    let skipped = 0;

    for (const item of foundItems) {
      if (isDuplicateStop(runningList, item)) {
        skipped += 1;
        continue;
      }
      runningList.push({
        formatted: item.formatted,
        lat: item.lat,
        lon: item.lon,
      });
      uniqueToAdd.push({
        id: item.id,
        rawInput: item.rawInput,
        formatted: item.formatted,
        lat: item.lat,
        lon: item.lon,
        note: item.note,
        approximatePosition: item.approximatePosition,
      });
    }

    if (uniqueToAdd.length > 0) {
      onAddStops(uniqueToAdd);
    }

    return { added: uniqueToAdd.length, skipped };
  }

  async function handleProcessList() {
    if (detectedCount === 0) {
      setErrorMsg("Cole pelo menos um endereço na caixa acima.");
      return;
    }

    if (exceedsLimit) {
      setErrorMsg(
        `Cole no máximo ${MAX_BATCH_LIMIT} endereços por vez (agora há ${detectedCount}).`
      );
      return;
    }

    setIsLoading(true);
    setProgress({ done: 0, total: detectedCount });
    setErrorMsg(null);
    setAddedCount(null);
    setDuplicateCount(0);
    setFarAwayItems([]);
    setNotFoundItems([]);

    const runningList: Array<Pick<RouteStop, "formatted" | "lat" | "lon">> =
      existingStops.map((s) => ({
        formatted: s.formatted,
        lat: s.lat,
        lon: s.lon,
      }));

    let totalAdded = 0;
    let totalSkipped = 0;
    const accumulatedFar: GeocodeBatchFarItem[] = [];
    const accumulatedNotFound: string[] = [];

    // 1) Resolve localmente primeiro o que já está no cache (0 créditos na Geoapify)
    const cachedFound: GeocodeBatchFoundItem[] = [];
    const uncachedLines: string[] = [];

    for (const line of detectedLines) {
      const { cleanAddress, extractedNote } = splitAddressAndNote(line);
      const cached = getCachedBatchItem(cleanAddress, origin);
      if (cached) {
        cachedFound.push({
          ...cached,
          note: extractedNote ?? cached.note,
        });
      } else {
        uncachedLines.push(line);
      }
    }

    if (cachedFound.length > 0) {
      const res = appendUniqueItems(cachedFound, runningList);
      totalAdded += res.added;
      totalSkipped += res.skipped;
      setProgress({ done: cachedFound.length, total: detectedCount });
    }

    // 2) Envia apenas os inéditos em sub-lotes de 10 para evitar timeout na Vercel
    try {
      for (let i = 0; i < uncachedLines.length; i += CHUNK_SIZE) {
        const chunk = uncachedLines.slice(i, i + CHUNK_SIZE);
        const response = await fetch("/api/geocode-batch", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            lines: chunk,
            biasLat: origin.lat,
            biasLon: origin.lon,
            originLabel: origin.label,
          }),
        });

        const data = (await response.json()) as GeocodeBatchResponse;

        if (!response.ok) {
          setErrorMsg(
            data.error ||
              "Não conseguimos ler esses endereços agora. Tente novamente."
          );
          break;
        }

        for (const item of data.found) {
          setCachedBatchItem(item.rawInput, origin, item);
        }

        const res = appendUniqueItems(data.found, runningList);
        totalAdded += res.added;
        totalSkipped += res.skipped;

        if (Array.isArray(data.farAway)) {
          accumulatedFar.push(...data.farAway);
        }
        if (Array.isArray(data.notFound)) {
          accumulatedNotFound.push(...data.notFound);
        }

        setProgress({
          done: Math.min(
            detectedCount,
            cachedFound.length + i + chunk.length
          ),
          total: detectedCount,
        });
      }

      setAddedCount(totalAdded);
      setDuplicateCount(totalSkipped);
      setFarAwayItems(accumulatedFar);
      setNotFoundItems(accumulatedNotFound);

      if (
        accumulatedFar.length === 0 &&
        accumulatedNotFound.length === 0 &&
        (totalAdded > 0 || totalSkipped > 0)
      ) {
        setRawText("");
      }
    } catch {
      setErrorMsg(
        "Sem conexão com a internet no momento. Verifique o sinal e tente de novo."
      );
    } finally {
      setIsLoading(false);
      setProgress(null);
    }
  }

  async function handleRetrySingle(index: number) {
    const text = notFoundItems[index]?.trim();
    if (!text) return;

    setRetryingIdx(index);
    setErrorMsg(null);

    try {
      const response = await fetch("/api/geocode-batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lines: [text],
          biasLat: origin.lat,
          biasLon: origin.lon,
          originLabel: origin.label,
        }),
      });

      const data = (await response.json()) as GeocodeBatchResponse;

      if (response.ok && data.found.length > 0) {
        for (const item of data.found) {
          setCachedBatchItem(item.rawInput, origin, item);
        }
        const runningList = existingStops.map((s) => ({
          formatted: s.formatted,
          lat: s.lat,
          lon: s.lon,
        }));
        const res = appendUniqueItems(data.found, runningList);
        setAddedCount((prev) => (prev ?? 0) + res.added);
        setDuplicateCount((prev) => prev + res.skipped);
        setNotFoundItems((prev) => prev.filter((_, i) => i !== index));
      } else if (response.ok && data.farAway && data.farAway.length > 0) {
        setFarAwayItems((prev) => [...prev, ...data.farAway!]);
        setNotFoundItems((prev) => prev.filter((_, i) => i !== index));
      } else {
        setErrorMsg(
          `Ainda não achamos "${text}". Tente incluir a cidade ou bairro.`
        );
      }
    } catch {
      setErrorMsg("Sem conexão para buscar esse endereço agora.");
    } finally {
      setRetryingIdx(null);
    }
  }

  function handleConfirmFarItem(index: number) {
    const item = farAwayItems[index];
    if (!item) return;

    const runningList = existingStops.map((s) => ({
      formatted: s.formatted,
      lat: s.lat,
      lon: s.lon,
    }));
    const res = appendUniqueItems([item], runningList);
    setAddedCount((prev) => (prev ?? 0) + res.added);
    setDuplicateCount((prev) => prev + res.skipped);
    setFarAwayItems((prev) => prev.filter((_, i) => i !== index));
  }

  function handleCloseAndReset() {
    setErrorMsg(null);
    onClose();
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="batch-modal-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/70 p-3 sm:items-center"
      onClick={(event) => {
        if (event.target === event.currentTarget) handleCloseAndReset();
      }}
    >
      <div className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-3xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300">
              <ClipboardPaste className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="batch-modal-title"
                className="text-xl font-extrabold text-slate-900 dark:text-slate-50"
              >
                Colar vários do WhatsApp
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                Um endereço por linha (até {MAX_BATCH_LIMIT} por vez).
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleCloseAndReset}
            aria-label="Fechar janela"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-slate-100 text-slate-700 active:scale-[0.98] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <X className="h-6 w-6" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 flex items-center justify-between gap-2">
          <label
            htmlFor="whatsapp-paste-area"
            className="text-base font-bold text-slate-800 dark:text-slate-100"
          >
            Cole a lista aqui
          </label>
          <span
            aria-live="polite"
            className={`rounded-full px-2.5 py-0.5 text-xs font-extrabold ${
              exceedsLimit
                ? "bg-red-100 text-red-700 dark:bg-red-950/70 dark:text-red-300"
                : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200"
            }`}
          >
            {detectedCount} de {MAX_BATCH_LIMIT} endereços
          </span>
        </div>

        <textarea
          ref={textareaRef}
          id="whatsapp-paste-area"
          rows={6}
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
          aria-describedby="whatsapp-paste-hint"
          placeholder={
            "Exemplo:\n1 - Rua das Flores, 120 - Centro\n2 - Av. Brasil, 450 - Apto 12 (portão azul)"
          }
          className="mt-2 w-full rounded-2xl border-2 border-slate-300 bg-slate-50 p-3.5 text-base text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-50 dark:placeholder:text-slate-400 dark:focus:border-emerald-500 dark:focus:bg-slate-800"
        />
        <p
          id="whatsapp-paste-hint"
          className="mt-1 text-xs text-slate-500 dark:text-slate-400"
        >
          Numerações, CEP e observações (ex.: Apto, Falar com...) são
          separados automaticamente.
        </p>

        {progress && (
          <div className="mt-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-3 dark:border-emerald-800 dark:bg-emerald-950/50">
            <p className="text-sm font-extrabold text-emerald-900 dark:text-emerald-200">
              Localizando {progress.done} de {progress.total}...
            </p>
            <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-emerald-200 dark:bg-emerald-900">
              <div
                className="h-full rounded-full bg-emerald-600 transition-all"
                style={{
                  width: `${Math.round((progress.done / progress.total) * 100)}%`,
                }}
              />
            </div>
          </div>
        )}

        {exceedsLimit && (
          <div
            role="alert"
            className="mt-3 flex items-start gap-2 rounded-2xl border border-amber-300 bg-amber-50 p-3 text-sm font-bold text-amber-950 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-100"
          >
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <span>
              Você colou {detectedCount} endereços. Apague{" "}
              {detectedCount - MAX_BATCH_LIMIT} linha(s) para enviar até{" "}
              {MAX_BATCH_LIMIT} por vez.
            </span>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="mt-3 flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 p-3 text-sm font-medium text-red-800 dark:border-red-900 dark:bg-red-950/60 dark:text-red-200"
          >
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
        )}

        {(addedCount !== null && addedCount > 0) || duplicateCount > 0 ? (
          <div
            role="status"
            aria-live="polite"
            className="mt-3 flex items-center gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5 text-base font-bold text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200"
          >
            <CheckCircle2
              className="h-6 w-6 shrink-0 text-emerald-600 dark:text-emerald-400"
              aria-hidden="true"
            />
            <span>
              {addedCount && addedCount > 0
                ? `${addedCount} ${
                    addedCount === 1
                      ? "endereço adicionado à sua lista!"
                      : "endereços adicionados à sua lista!"
                  }`
                : "Todos esses endereços já estavam na sua lista."}
              {duplicateCount > 0 && addedCount && addedCount > 0
                ? ` (${duplicateCount} repetido${
                    duplicateCount > 1 ? "s ignorados" : " ignorado"
                  })`
                : ""}
            </span>
          </div>
        ) : null}

        {farAwayItems.length > 0 && (
          <div className="mt-4 rounded-2xl border border-amber-300 bg-amber-50 p-3.5 dark:border-amber-800 dark:bg-amber-950/50">
            <div className="flex items-start gap-2 text-amber-950 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
              <div>
                <p className="text-base font-extrabold">
                  {farAwayItems.length === 1
                    ? "1 endereço parece estar em outra cidade:"
                    : `${farAwayItems.length} endereços parecem estar em outra cidade:`}
                </p>
                <p className="text-sm text-amber-900 dark:text-amber-100">
                  Confira antes de adicionar para não ir para o lugar errado.
                </p>
              </div>
            </div>

            <div className="mt-3 space-y-2.5">
              {farAwayItems.map((item, idx) => (
                <div
                  key={`${item.id}-${idx}`}
                  className="rounded-xl border border-amber-200 bg-white p-3 dark:border-amber-800 dark:bg-slate-900"
                >
                  <div className="flex items-start gap-2">
                    <MapPin
                      className="mt-0.5 h-4 w-4 shrink-0 text-amber-600"
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 dark:text-slate-50">
                        {item.formatted}
                      </p>
                      <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                        Fica a {item.distanceKm.toLocaleString("pt-BR")} km da sua
                        saída (digitado: &ldquo;{item.rawInput}&rdquo;)
                      </p>
                    </div>
                  </div>
                  <div className="mt-2.5 flex gap-2">
                    <button
                      type="button"
                      onClick={() => handleConfirmFarItem(idx)}
                      className="min-h-[44px] flex-1 rounded-xl bg-emerald-600 px-3 text-sm font-bold text-white active:scale-[0.98]"
                    >
                      Confirmar mesmo assim
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onUseMainSearch(item.rawInput);
                        setFarAwayItems((prev) =>
                          prev.filter((_, i) => i !== idx)
                        );
                        onClose();
                      }}
                      className="min-h-[44px] rounded-xl border border-slate-300 bg-slate-100 px-3 text-sm font-bold text-slate-800 active:scale-[0.98] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    >
                      Corrigir cidade
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {notFoundItems.length > 0 && (
          <div className="mt-4 rounded-2xl border border-amber-300 bg-amber-50 p-3.5 dark:border-amber-800 dark:bg-amber-950/50">
            <p className="text-base font-extrabold text-amber-950 dark:text-amber-200">
              Não conseguimos achar {notFoundItems.length}{" "}
              {notFoundItems.length === 1 ? "endereço" : "endereços"}:
            </p>
            <p className="mt-0.5 text-sm text-amber-900 dark:text-amber-100">
              Corrija o nome da rua ou coloque a cidade e toque em{" "}
              <strong>Tentar de novo</strong>.
            </p>
            <div className="mt-3 space-y-2.5">
              {notFoundItems.map((item, idx) => (
                <div
                  key={`${idx}-${item}`}
                  className="rounded-xl border border-amber-200 bg-white p-2.5 dark:border-amber-800 dark:bg-slate-900"
                >
                  <input
                    type="text"
                    value={item}
                    onChange={(e) => {
                      const val = e.target.value;
                      setNotFoundItems((prev) =>
                        prev.map((old, i) => (i === idx ? val : old))
                      );
                    }}
                    aria-label={`Corrigir endereço ${idx + 1}`}
                    className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-base text-slate-900 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-50"
                  />
                  <div className="mt-2 flex gap-2">
                    <button
                      type="button"
                      disabled={retryingIdx === idx}
                      onClick={() => handleRetrySingle(idx)}
                      className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-sm font-bold text-white active:scale-[0.98] disabled:opacity-60"
                    >
                      {retryingIdx === idx ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <RefreshCw className="h-4 w-4" aria-hidden="true" />
                      )}
                      Tentar de novo
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onUseMainSearch(item);
                        setNotFoundItems((prev) =>
                          prev.filter((_, i) => i !== idx)
                        );
                        onClose();
                      }}
                      className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-slate-100 px-3 text-sm font-bold text-slate-800 active:scale-[0.98] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    >
                      <Search className="h-4 w-4" aria-hidden="true" />
                      Buscar
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="mt-5 flex flex-col gap-2.5">
          <button
            type="button"
            disabled={isLoading || exceedsLimit}
            onClick={handleProcessList}
            className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-4 text-lg font-extrabold text-white shadow-sm transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isLoading ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                Procurando endereços...
              </>
            ) : (
              "Adicionar todos"
            )}
          </button>

          <button
            type="button"
            onClick={handleCloseAndReset}
            className="flex min-h-[48px] w-full items-center justify-center rounded-2xl border border-slate-300 bg-white px-4 text-base font-bold text-slate-700 active:scale-[0.98] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            {addedCount !== null &&
            notFoundItems.length === 0 &&
            farAwayItems.length === 0
              ? "Concluir e voltar para lista"
              : "Fechar"}
          </button>
        </div>
      </div>
    </div>
  );
}
