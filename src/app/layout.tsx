import type { Metadata, Viewport } from "next";
import { PwaRegistrar } from "@/components/PwaRegistrar";
import "./globals.css";

export const metadata: Metadata = {
  title: "Rota Fácil — Roteirizador de Entregas",
  description:
    "Organize suas entregas na ordem mais rápida e abra direto no Waze ou Google Maps.",
  manifest: "/manifest.json",
  applicationName: "Rota Fácil",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Rota Fácil",
  },
  icons: {
    icon: [
      { url: "/icon-192x192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512x512.png", sizes: "512x512", type: "image/png" },
      { url: "/icon.svg", type: "image/svg+xml" },
    ],
    apple: [
      { url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#059669",
};

const THEME_INIT_SCRIPT = `(function(){try{var s=JSON.parse(localStorage.getItem("rota-facil:v1")||"{}");if(s&&s.theme==="dark"){document.documentElement.classList.add("dark");}else{document.documentElement.classList.remove("dark");}}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-dvh bg-slate-50 text-slate-900 antialiased transition-colors selection:bg-emerald-200 selection:text-slate-900 dark:bg-slate-950 dark:text-slate-50 dark:selection:bg-emerald-700 dark:selection:text-white">
        <PwaRegistrar />
        {children}
      </body>
    </html>
  );
}
