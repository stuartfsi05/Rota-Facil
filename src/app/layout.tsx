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

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR">
      <body className="min-h-dvh bg-slate-50 text-slate-900 antialiased selection:bg-emerald-200 selection:text-slate-900">
        <PwaRegistrar />
        {children}
      </body>
    </html>
  );
}
