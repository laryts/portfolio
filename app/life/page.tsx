import type { Metadata } from "next"
import { LifeApp } from "@/components/life/app"

export const metadata: Metadata = {
  title: "Lari's life",
  // Permite "Adicionar à tela de início" no celular. Fica em /images para não passar pelo redirecionamento de idioma.
  manifest: "/images/life/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Lari's life" },
  icons: { apple: "/images/life/icon-180.png" },
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
}

export default function LifePage() {
  return <LifeApp />
}
