"use client";

import { HelpCircle, Route } from "lucide-react";
import type { GpsApp } from "@/types/route";

interface HeaderProps {
  gpsPreference: GpsApp;
  onChangeGpsPreference: (gps: GpsApp) => void;
  onOpenHelp: () => void;
}

export function Header({
  gpsPreference,
  onChangeGpsPreference,
  onOpenHelp,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-md items-center justify-between gap-2 px-3 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm">
            <Route className="h-5 w-5" aria-hidden="true" />
          </div>
          <span className="truncate text-lg font-extrabold tracking-tight text-slate-900">
            Rota Fácil
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <div
            role="group"
            aria-label="Aplicativo de GPS preferido"
            className="flex items-center rounded-xl border border-slate-200 bg-slate-100 p-1"
          >
            <button
              type="button"
              onClick={() => onChangeGpsPreference("waze")}
              aria-pressed={gpsPreference === "waze"}
              className={`min-h-[38px] rounded-lg px-2.5 text-sm font-bold transition active:scale-[0.98] ${
                gpsPreference === "waze"
                  ? "bg-blue-600 text-white shadow-sm"
                  : "text-slate-700 hover:text-slate-900"
              }`}
            >
              Waze
            </button>
            <button
              type="button"
              onClick={() => onChangeGpsPreference("google_maps")}
              aria-pressed={gpsPreference === "google_maps"}
              className={`min-h-[38px] rounded-lg px-2.5 text-sm font-bold transition active:scale-[0.98] ${
                gpsPreference === "google_maps"
                  ? "bg-blue-600 text-white shadow-sm"
                  : "text-slate-700 hover:text-slate-900"
              }`}
            >
              Maps
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenHelp}
            aria-label="Como usar o Rota Fácil"
            title="Ajuda rápida"
            className="flex h-11 w-11 items-center justify-center rounded-full border border-slate-300 bg-white text-slate-800 transition hover:bg-slate-100 active:scale-[0.98]"
          >
            <HelpCircle className="h-6 w-6" aria-hidden="true" />
          </button>
        </div>
      </div>
    </header>
  );
}
