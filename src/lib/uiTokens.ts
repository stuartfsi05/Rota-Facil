export const SURFACE = {
  card: "rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900",
  cardCompact:
    "rounded-2xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-800 dark:bg-slate-900",
  cardHero:
    "rounded-3xl border-2 border-blue-600 bg-white p-4 shadow-md dark:border-blue-500 dark:bg-slate-900",
  cardHighlightEmerald:
    "rounded-2xl border-2 border-emerald-500 bg-emerald-50 p-4 dark:border-emerald-600 dark:bg-emerald-950/60",
  cardHighlightBlue:
    "rounded-2xl border-2 border-blue-200 bg-blue-50 p-4 dark:border-blue-800 dark:bg-blue-950/50",
  cardHighlightAmber:
    "rounded-2xl border-2 border-amber-300 bg-amber-50 p-3 dark:border-amber-700 dark:bg-amber-950/50",
  cardSubtle:
    "rounded-2xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950/60",
  modalOverlay:
    "fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 p-0 sm:items-center sm:p-4 dark:bg-black/75",
  modalPanel:
    "w-full max-w-md rounded-t-3xl border border-slate-200 bg-white p-5 shadow-2xl sm:rounded-3xl dark:border-slate-800 dark:bg-slate-900",
  toast:
    "mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl border-2 border-slate-700 bg-slate-900 px-4 py-3 text-white shadow-2xl dark:border-slate-600 dark:bg-slate-800",
} as const;

export const BTN = {
  primaryEmerald:
    "flex min-h-[56px] w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-4 text-lg font-extrabold text-white shadow-md transition-transform hover:bg-emerald-700 active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500 disabled:shadow-none dark:disabled:bg-slate-800 dark:disabled:text-slate-500",
  modalPrimaryEmerald:
    "flex min-h-[56px] w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-4 text-base font-extrabold text-white shadow-sm transition-transform hover:bg-emerald-700 active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500 dark:disabled:bg-slate-800 dark:disabled:text-slate-500",
  primaryBlue:
    "flex min-h-[56px] w-full items-center justify-center gap-2 rounded-2xl bg-blue-600 px-4 text-base font-extrabold text-white shadow-md transition-transform hover:bg-blue-700 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60",
  heroBlue:
    "flex min-h-[60px] w-full items-center justify-center gap-2.5 rounded-2xl bg-blue-600 px-4 text-lg font-extrabold text-white shadow-md transition-transform hover:bg-blue-700 active:scale-[0.98]",
  heroEmerald:
    "flex min-h-[60px] w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-4 text-lg font-extrabold text-white shadow-md transition-transform hover:bg-emerald-700 active:scale-[0.98]",
  secondary:
    "flex min-h-[56px] w-full items-center justify-center gap-2 rounded-2xl border-2 border-slate-300 bg-white px-4 text-base font-bold text-slate-800 transition-transform hover:bg-slate-50 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700",
  secondaryCompact:
    "flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl border-2 border-slate-300 bg-white px-4 text-base font-bold text-slate-800 transition-transform hover:bg-slate-50 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700",
  tertiary:
    "inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 transition-transform hover:bg-slate-100 active:scale-[0.98] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700",
  iconCircle:
    "flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-slate-100 text-slate-700 transition-transform hover:bg-slate-200 active:scale-[0.96] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700",
  modalClose:
    "flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-slate-100 text-slate-700 transition-transform hover:bg-slate-200 active:scale-[0.98] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700",
  iconSquare:
    "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 transition-transform active:scale-[0.96] disabled:opacity-35 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200",
  destructiveOutline:
    "flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl border-2 border-red-200 bg-red-50 px-4 text-base font-bold text-red-700 transition-transform hover:bg-red-100 active:scale-[0.98] dark:border-red-900 dark:bg-red-950/50 dark:text-red-300 dark:hover:bg-red-950/80",
  destructiveSolid:
    "flex min-h-[56px] w-full items-center justify-center gap-2 rounded-2xl bg-red-600 px-4 text-base font-extrabold text-white shadow-sm transition-transform hover:bg-red-700 active:scale-[0.98]",
  destructiveIcon:
    "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-red-200 bg-red-50 text-red-600 transition-transform hover:bg-red-100 active:scale-[0.96] dark:border-red-900 dark:bg-red-950/60 dark:text-red-300 dark:hover:bg-red-950",
} as const;

export const TEXT = {
  screenTitle: "text-2xl font-extrabold tracking-tight text-slate-900 dark:text-slate-50",
  screenSubtitle: "mt-1 text-base text-slate-600 dark:text-slate-300",
  modalTitle: "text-xl font-extrabold tracking-tight text-slate-900 dark:text-slate-50",
  modalSubtitle: "mt-0.5 text-sm text-slate-600 dark:text-slate-300",
  sectionTitle: "text-lg font-extrabold text-slate-900 dark:text-slate-50",
  overline: "text-xs font-bold tracking-wide text-slate-500 uppercase dark:text-slate-400",
  body: "text-base text-slate-700 dark:text-slate-200",
  muted: "text-sm text-slate-600 dark:text-slate-300",
} as const;

export const BADGE = {
  modalIconEmerald:
    "flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300",
  modalIconRed:
    "flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-red-100 text-red-600 dark:bg-red-950 dark:text-red-300",
  modalIconBlue:
    "flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300",
  cardStep:
    "flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-900 text-sm font-extrabold text-white dark:bg-slate-100 dark:text-slate-900",
  warning:
    "inline-flex items-center gap-1 rounded-lg bg-amber-100 px-2 py-0.5 text-xs font-extrabold text-amber-800 dark:bg-amber-950 dark:text-amber-200",
  pillNeutral:
    "rounded-xl bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200",
} as const;

export const INPUT = {
  search:
    "min-h-[56px] w-full rounded-2xl border-2 border-slate-300 bg-white py-3 pr-11 pl-11 text-base font-medium text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-50 dark:placeholder:text-slate-500",
  field:
    "min-h-[48px] w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-base font-medium text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-50 dark:placeholder:text-slate-500 dark:focus:bg-slate-900",
  textarea:
    "min-h-[170px] w-full rounded-2xl border-2 border-slate-300 bg-slate-50 p-3 text-base text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-50 dark:placeholder:text-slate-500 dark:focus:bg-slate-900",
} as const;

export const SEGMENTED = {
  trackCompact:
    "flex items-center rounded-xl border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-800",
  track:
    "grid grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1 dark:border-slate-700 dark:bg-slate-800",
  activeEmerald: "rounded-lg bg-emerald-600 text-white shadow-sm",
  activeBlue: "rounded-lg bg-blue-600 text-white shadow-sm",
  inactive:
    "rounded-lg text-slate-700 hover:text-slate-900 dark:text-slate-200 dark:hover:text-white",
} as const;
