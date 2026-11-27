"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import {
  Download,
  HelpCircle,
  ListPlus,
  LocateFixed,
  Moon,
  Navigation,
  Smartphone,
  Sun,
  X,
} from "lucide-react";
import { BADGE, BTN, SURFACE, TEXT } from "@/lib/uiTokens";
import type { ThemeMode } from "@/types/route";

interface HelpModalProps {
  isOpen: boolean;
  theme: ThemeMode;
  onToggleTheme: () => void;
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

export function HelpModal({
  isOpen,
  theme,
  onToggleTheme,
  onClose,
}: HelpModalProps) {
  const canInstallPrompt = useSyncExternalStore(
    subscribeInstallPrompt,
    getInstallPromptSnapshot,
    () => false
  );
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isDark = theme === "dark";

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
      className={SURFACE.modalOverlay}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className={`max-h-[90dvh] overflow-y-auto ${SURFACE.modalPanel}`}>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className={BADGE.modalIconEmerald}>
              <HelpCircle className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <h2 id="help-modal-title" className={TEXT.modalTitle}>
                Como usar em 3 passos
              </h2>
              <p className={TEXT.modalSubtitle}>
                Simples, rápido e direto no seu celular.
              </p>
            </div>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Fechar ajuda"
            className={BTN.modalClose}
          >
            <X className="h-6 w-6" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-5 space-y-3">
          <div className={`flex items-start gap-3.5 ${SURFACE.cardSubtle}`}>
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white">
              <LocateFixed className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <p className="text-base font-extrabold text-slate-900 dark:text-slate-50">
                1. Escolha o Ponto de Saída
              </p>
              <p className="mt-0.5 text-sm text-slate-700 dark:text-slate-300">
                Toque em <strong>Usar onde estou agora</strong> ou digite seu
                endereço de partida. Você pode salvar esse endereço para os
                próximos dias.
              </p>
            </div>
          </div>

          <div className={`flex items-start gap-3.5 ${SURFACE.cardSubtle}`}>
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
              <ListPlus className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <p className="text-base font-extrabold text-slate-900 dark:text-slate-50">
                2. Coloque as Entregas de Hoje
              </p>
              <p className="mt-0.5 text-sm text-slate-700 dark:text-slate-300">
                Digite a rua com o número, fale no microfone ou cole vários
                endereços de uma vez do WhatsApp. Depois toque em{" "}
                <strong>Montar meu roteiro</strong>.
              </p>
            </div>
          </div>

          <div className={`flex items-start gap-3.5 ${SURFACE.cardSubtle}`}>
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-slate-950">
              <Navigation className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <p className="text-base font-extrabold text-slate-900 dark:text-slate-50">
                3. Siga a Ordem no Waze ou Maps
              </p>
              <p className="mt-0.5 text-sm text-slate-700 dark:text-slate-300">
                Lá no alto você escolhe entre <strong>Waze</strong> e{" "}
                <strong>Maps</strong>. Toque em <strong>Abrir no GPS</strong>{" "}
                e, ao entregar, toque em <strong>Já entreguei</strong>.
              </p>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onToggleTheme}
          className={`mt-4 ${BTN.secondaryCompact}`}
        >
          {isDark ? (
            <>
              <Sun className="h-5 w-5 text-amber-400" aria-hidden="true" />
              Mudar para Modo Claro
            </>
          ) : (
            <>
              <Moon className="h-5 w-5" aria-hidden="true" />
              Mudar para Modo Escuro (Noite)
            </>
          )}
        </button>

        <div className={`mt-4 ${SURFACE.cardHighlightEmerald}`}>
          <div className="flex items-center gap-2 text-emerald-900 dark:text-emerald-300">
            <Smartphone className="h-5 w-5 shrink-0" aria-hidden="true" />
            <p className="text-base font-extrabold">
              Instalar na tela inicial do celular
            </p>
          </div>
          {canInstallPrompt ? (
            <button
              type="button"
              onClick={handleInstallApp}
              className={`mt-3 ${BTN.modalPrimaryEmerald}`}
            >
              <Download className="h-5 w-5" aria-hidden="true" />
              Instalar Rota Fácil agora
            </button>
          ) : (
            <p className="mt-1.5 text-sm text-emerald-950 dark:text-emerald-100">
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
          className={`mt-5 ${BTN.modalPrimaryEmerald}`}
        >
          Entendi, vamos lá!
        </button>
      </div>
    </div>
  );
}
