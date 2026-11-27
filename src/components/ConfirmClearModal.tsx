"use client";

import { useEffect, useRef } from "react";
import { AlertTriangle, X } from "lucide-react";
import { BADGE, BTN, SURFACE, TEXT } from "@/lib/uiTokens";

interface ConfirmClearModalProps {
  isOpen: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmClearModal({
  isOpen,
  onCancel,
  onConfirm,
}: ConfirmClearModalProps) {
  const cancelButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    cancelButtonRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onCancel]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-clear-title"
      className={SURFACE.modalOverlay}
      onClick={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
    >
      <div className={SURFACE.modalPanel}>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className={BADGE.modalIconRed}>
              <AlertTriangle className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <h2 id="confirm-clear-title" className={TEXT.modalTitle}>
                Começar tudo de novo?
              </h2>
              <p className={TEXT.modalSubtitle}>
                Ação irreversível para a lista de hoje.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Fechar confirmação"
            className={BTN.modalClose}
          >
            <X className="h-6 w-6" aria-hidden="true" />
          </button>
        </div>

        <p className={`mt-4 ${TEXT.body}`}>
          Isso vai apagar as entregas de hoje. Tem certeza?
        </p>

        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button
            ref={cancelButtonRef}
            type="button"
            onClick={onCancel}
            className={BTN.secondary}
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={BTN.destructiveSolid}
          >
            Sim, apagar tudo
          </button>
        </div>
      </div>
    </div>
  );
}
