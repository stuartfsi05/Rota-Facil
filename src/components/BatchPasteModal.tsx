"use client";

import { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ClipboardPaste,
  Loader2,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import type {
  GeocodeBatchResponse,
  OriginPoint,
  RouteStop,
} from "@/types/route";

interface BatchPasteModalProps {
  isOpen: boolean;
  origin: OriginPoint;
  onClose: () => void;
  onAddStops: (stops: Array<Omit<RouteStop, "sequenceNumber">>) => void;
  onUseMainSearch: (text: string) => void;
}

export function BatchPasteModal({
  isOpen,
  origin,
  onClose,
  onAddStops,
  onUseMainSearch,
}: BatchPasteModalProps) {
  const [rawText, setRawText] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [addedCount, setAddedCount] = useState<number | null>(null);
  const [notFoundItems, setNotFoundItems] = useState<string[]>([]);
  const [retryingIdx, setRetryingIdx] = useState<number | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  async function handleProcessList() {
    const lines = rawText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);

    if (lines.length === 0) {
      setErrorMsg("Cole pelo menos um endereço na caixa acima.");
      return;
    }

    setIsLoading(true);
    setErrorMsg(null);
    setAddedCount(null);
    setNotFoundItems([]);

    try {
      const response = await fetch("/api/geocode-batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lines,
          biasLat: origin.lat,
          biasLon: origin.lon,
        }),
      });

      const data = (await response.json()) as GeocodeBatchResponse;

      if (!response.ok) {
        setErrorMsg(
          data.error ||
            "Não conseguimos ler esses endereços agora. Tente novamente."
        );
        return;
      }

      if (data.found.length > 0) {
        onAddStops(
          data.found.map((item) => ({
            id: item.id,
            rawInput: item.rawInput,
            formatted: item.formatted,
            lat: item.lat,
            lon: item.lon,
          }))
        );
      }

      setAddedCount(data.found.length);
      setNotFoundItems(data.notFound);

      if (data.notFound.length === 0 && data.found.length > 0) {
        setRawText("");
      }
    } catch {
      setErrorMsg(
        "Sem conexão com a internet no momento. Verifique o sinal e tente de novo."
      );
    } finally {
      setIsLoading(false);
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
        }),
      });

      const data = (await response.json()) as GeocodeBatchResponse;

      if (response.ok && data.found.length > 0) {
        onAddStops(
          data.found.map((item) => ({
            id: item.id,
            rawInput: item.rawInput,
            formatted: item.formatted,
            lat: item.lat,
            lon: item.lon,
          }))
        );
        setAddedCount((prev) => (prev ?? 0) + data.found.length);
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

  function handleCloseAndReset() {
    setErrorMsg(null);
    onClose();
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="batch-modal-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 p-3 sm:items-center"
      onClick={(event) => {
        if (event.target === event.currentTarget) handleCloseAndReset();
      }}
    >
      <div className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-3xl bg-white p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
              <ClipboardPaste className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="batch-modal-title"
                className="text-xl font-extrabold text-slate-900"
              >
                Colar vários do WhatsApp
              </h2>
              <p className="text-sm text-slate-600">
                Um endereço por linha (até 50 por vez).
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleCloseAndReset}
            aria-label="Fechar janela"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-slate-100 text-slate-700 active:scale-[0.98]"
          >
            <X className="h-6 w-6" aria-hidden="true" />
          </button>
        </div>

        <label
          htmlFor="whatsapp-paste-area"
          className="mt-4 block text-base font-bold text-slate-800"
        >
          Cole a lista aqui, um endereço por linha
        </label>
        <textarea
          id="whatsapp-paste-area"
          rows={6}
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
          placeholder={
            "Exemplo:\n1 - Rua das Flores, 120 - Centro\n2 - Av. Brasil, 450 - Campinas"
          }
          className="mt-2 w-full rounded-2xl border-2 border-slate-300 bg-slate-50 p-3.5 text-base text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:bg-white focus:outline-none"
        />

        {errorMsg && (
          <div
            role="alert"
            className="mt-3 flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 p-3 text-sm font-medium text-red-800"
          >
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
        )}

        {addedCount !== null && addedCount > 0 && (
          <div className="mt-3 flex items-center gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5 text-base font-bold text-emerald-900">
            <CheckCircle2 className="h-6 w-6 shrink-0 text-emerald-600" aria-hidden="true" />
            <span>
              {addedCount}{" "}
              {addedCount === 1
                ? "endereço adicionado à sua lista!"
                : "endereços adicionados à sua lista!"}
            </span>
          </div>
        )}

        {notFoundItems.length > 0 && (
          <div className="mt-4 rounded-2xl border border-amber-300 bg-amber-50 p-3.5">
            <p className="text-base font-extrabold text-amber-950">
              Não conseguimos achar {notFoundItems.length}{" "}
              {notFoundItems.length === 1 ? "endereço" : "endereços"}:
            </p>
            <p className="mt-0.5 text-sm text-amber-900">
              Corrija o nome da rua ou coloque a cidade e toque em{" "}
              <strong>Tentar de novo</strong>.
            </p>
            <div className="mt-3 space-y-2.5">
              {notFoundItems.map((item, idx) => (
                <div
                  key={`${idx}-${item}`}
                  className="rounded-xl border border-amber-200 bg-white p-2.5"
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
                    className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-base text-slate-900 focus:border-emerald-600 focus:outline-none"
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
                      className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-slate-100 px-3 text-sm font-bold text-slate-800 active:scale-[0.98]"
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
            disabled={isLoading}
            onClick={handleProcessList}
            className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-4 text-lg font-extrabold text-white shadow-sm transition active:scale-[0.98] disabled:opacity-60"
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
            className="flex min-h-[48px] w-full items-center justify-center rounded-2xl border border-slate-300 bg-white px-4 text-base font-bold text-slate-700 active:scale-[0.98]"
          >
            {addedCount && notFoundItems.length === 0
              ? "Concluir e voltar para lista"
              : "Fechar"}
          </button>
        </div>
      </div>
    </div>
  );
}
