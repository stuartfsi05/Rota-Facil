"use client";

import { HelpCircle, Moon, Route, Sun } from "lucide-react";
import { BTN, SEGMENTED } from "@/lib/uiTokens";
import type { GpsApp, ThemeMode } from "@/types/route";

interface HeaderProps {
  gpsPreference: GpsApp;
  theme: ThemeMode;
  compact?: boolean;
  onChangeGpsPreference: (gps: GpsApp) => void;
  onToggleTheme: () => void;
  onOpenHelp: () => void;
}

export function Header({
  gpsPreference,
  theme,
  compact = false,
  onChangeGpsPreference,
  onToggleTheme,
  onOpenHelp,
}: HeaderProps) {
  const isDark = theme === "dark";

  return (
    <header className="border-b border-slate-200 bg-white/95 backdrop-blur-sm dark:border-slate-800 dark:bg-slate-900/95">
      <div
        className={`mx-auto flex max-w-md items-center justify-between gap-1.5 px-2.5 sm:gap-2 sm:px-3 ${
          compact ? "py-1.5" : "py-2.5"
        }`}
      >
        <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm sm:h-9 sm:w-9">
            <Route className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
          </div>
          <span className="truncate text-[15px] font-extrabold tracking-tight text-slate-900 sm:text-lg dark:text-slate-50">
            Rota Fácil
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
          <div
            role="group"
            aria-label="Aplicativo de GPS preferido"
            className={SEGMENTED.trackCompact}
          >
            <button
              type="button"
              onClick={() => onChangeGpsPreference("waze")}
              aria-pressed={gpsPreference === "waze"}
              className={`min-h-[38px] px-2 text-xs font-bold transition active:scale-[0.98] sm:text-sm ${
                gpsPreference === "waze"
                  ? SEGMENTED.activeBlue
                  : SEGMENTED.inactive
              }`}
            >
              Waze
            </button>
            <button
              type="button"
              onClick={() => onChangeGpsPreference("google_maps")}
              aria-pressed={gpsPreference === "google_maps"}
              className={`min-h-[38px] px-2 text-xs font-bold transition active:scale-[0.98] sm:text-sm ${
                gpsPreference === "google_maps"
                  ? SEGMENTED.activeBlue
                  : SEGMENTED.inactive
              }`}
            >
              Maps
            </button>
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-pressed={isDark}
            aria-label={isDark ? "Ativar modo claro" : "Ativar modo escuro"}
            title={isDark ? "Mudar para modo claro" : "Mudar para modo escuro"}
            className={`${BTN.iconCircle} dark:text-amber-400`}
          >
            {isDark ? (
              <Sun className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Moon className="h-5 w-5" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={onOpenHelp}
            aria-label="Como usar o Rota Fácil"
            title="Ajuda rápida"
            className={BTN.iconCircle}
          >
            <HelpCircle className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </header>
  );
}
