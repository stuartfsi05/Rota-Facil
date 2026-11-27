"use client";

import { useEffect, useSyncExternalStore } from "react";
import {
  Download,
  ListPlus,
  LocateFixed,
  Navigation,
  Smartphone,
  X,
} from "lucide-react";

interface HelpModalProps {
  isOpen: boolean;
  onClose: () => void;
}

function subscribeInstallPrompt(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("rota-facil:install-available", callback);
  window.addEventListener("rota-facil:install-completed", callback);
  return () => {
    window.removeEventListener("rota-facil:install-available", callback);
    window.removeEventListener("rota-facil:install-completed", callback);
  };
}

function getInstallPromptSnapshot(): boolean {
  if (typeof window === "undefined") return false;
  return Boolean(window.__rotaFacilDeferredPrompt);
}

export function HelpModal({ isOpen, onClose }: HelpModalProps) {
  const canInstallPrompt = useSyncExternalStore(
    subscribeInstallPrompt,
    getInstallPromptSnapshot,
    () => false
  );

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  async function handleInstallApp() {
    const promptEvent = window.__rotaFacilDeferredPrompt;
    if (!promptEvent) return;
    await promptEvent.prompt();
    await promptEvent.userChoice;
    window.__rotaFacilDeferredPrompt = null;
    window.dispatchEvent(new CustomEvent("rota-facil:install-completed"));
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="help-modal-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 p-3 sm:items-center"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-3xl bg-white p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              id="help-modal-title"
              className="text-xl font-extrabold text-slate-900"
            >
              Como usar em 3 passos
            </h2>
            <p className="mt-0.5 text-base text-slate-600">
              Simples, rápido e direto no seu celular.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar ajuda"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-slate-100 text-slate-700 active:scale-[0.98]"
          >
            <X className="h-6 w-6" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-5 space-y-3">
          <div className="flex items-start gap-3.5 rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white">
              <LocateFixed className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <p className="text-base font-extrabold text-slate-900">
                1. Escolha o Ponto de Saída
              </p>
              <p className="mt-0.5 text-sm text-slate-700">
                Toque em <strong>Usar onde estou agora</strong> ou digite seu
                endereço de partida. Você pode salvar esse endereço para os
                próximos dias.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3.5 rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
              <ListPlus className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <p className="text-base font-extrabold text-slate-900">
                2. Coloque as Entregas de Hoje
              </p>
              <p className="mt-0.5 text-sm text-slate-700">
                Digite a rua com o número, fale no microfone ou cole vários
                endereços de uma vez do WhatsApp. Depois toque em{" "}
                <strong>Montar meu roteiro</strong>.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3.5 rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-slate-950">
              <Navigation className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <p className="text-base font-extrabold text-slate-900">
                3. Siga a Ordem no Waze ou Maps
              </p>
              <p className="mt-0.5 text-sm text-slate-700">
                O app coloca a entrega mais próxima no topo. Toque em{" "}
                <strong>Abrir no GPS</strong> e, ao entregar, toque em{" "}
                <strong>Já entreguei</strong>.
              </p>
            </div>
          </div>
        </div>

        <div className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
          <div className="flex items-center gap-2 text-emerald-900">
            <Smartphone className="h-5 w-5 shrink-0" aria-hidden="true" />
            <p className="text-base font-extrabold">
              Instalar na tela inicial do celular
            </p>
          </div>
          {canInstallPrompt ? (
            <button
              type="button"
              onClick={handleInstallApp}
              className="mt-3 flex min-h-[56px] w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-4 text-base font-extrabold text-white shadow-sm active:scale-[0.98]"
            >
              <Download className="h-5 w-5" aria-hidden="true" />
              Instalar Rota Fácil agora
            </button>
          ) : (
            <p className="mt-1.5 text-sm text-emerald-950">
              No Chrome do Android: toque nos <strong>3 pontinhos (⋮)</strong>{" "}
              lá no alto e escolha{" "}
              <strong>Adicionar à tela inicial</strong> (ou{" "}
              <strong>Instalar aplicativo</strong>).
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={onClose}
          className="mt-5 flex min-h-[56px] w-full items-center justify-center rounded-2xl bg-slate-900 px-4 text-base font-extrabold text-white active:scale-[0.98]"
        >
          Entendi, vamos lá!
        </button>
      </div>
    </div>
  );
}
