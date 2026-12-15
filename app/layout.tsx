import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import "@fontsource-variable/inter/wght.css";
import "@fontsource-variable/space-grotesk/wght.css";
import "@fontsource-variable/outfit/wght.css";
import "./globals.css";
import "./dark-theme.css";
import "./premium-skin.css";
import "./studio.css";
import "./studio-screens.css";
import "./profile.css";
import "@fontsource/instrument-serif/400.css";
import "@fontsource/instrument-serif/400-italic.css";
import "./lamp-login.css";
import "./nav.css";
import "./form-rows.css";
import "./scrollbars.css";
import "./ticket-side.css";
import "./year-plan.css";
import "./select-list.css";
import "./panel-routine.css";
import "./season.css";
import "./season-theme.css";
import "./season-hub.css";
import "./season-login.css";
import { APP_DESCRIPTION } from "./brand";
import PwaRegister from "./pwa-register";
import ModalAccessibility from "./modal-accessibility";
import ConfirmHost from "./confirm-dialog";
import { THEME_BOOT_SCRIPT } from "./theme";
import { SEASON_BOOT_SCRIPT, currentSeason } from "./season";
import SeasonSync from "./season-sync";
import { loadBrand } from "./brand-store";
import { loadModules } from "./modules-store";
import { ModulesProvider } from "./modules-context";
import { DEFAULT_BRAND_COLOR, brandIconUrl, brandLogoUrl, brandPalette, themeCss, toPublicBrand } from "./brand-theme";
import { BRAND_STYLE_ID, BrandProvider } from "./brand-context";

export const dynamic = "force-dynamic";

// Nome, ícone e cor vêm da marca configurada em Administração → Marca (white label).
export async function generateMetadata(): Promise<Metadata> {
  const brand = await loadBrand();
  const logo = brandLogoUrl(brand);
  const favicon = toPublicBrand(brand).faviconUrl ?? logo;
  const description = brand.description || APP_DESCRIPTION;
  // Cartão do link colado no WhatsApp/Teams/e-mail: precisa do endereço completo da imagem.
  let site: URL | undefined;
  try {
    const head = await headers();
    const host = head.get("host");
    if (host) site = new URL(`${head.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https")}://${host}`);
  } catch { /* sem cabeçalhos: fica sem cartão */ }
  return {
    title: brand.name,
    description,
    ...(site ? {
      metadataBase: site,
      openGraph: { type: "website", locale: "pt_BR", siteName: brand.name, title: brand.name, description, url: site.origin, images: [{ url: new URL("/og.png", site).href, width: 1200, height: 630, alt: `${brand.name}: tudo da equipe em um só lugar` }] },
      twitter: { card: "summary_large_image", title: brand.name, description, images: [new URL("/og.png", site).href] },
    } : {}),
    // Sistema interno: fora dos buscadores (o worker também manda X-Robots-Tag e o robots.txt bloqueia tudo).
    robots: { index: false, follow: false },
    manifest: "/api/manifest",
    icons: { icon: favicon ?? "/favicon.png", shortcut: favicon ?? "/favicon.png", apple: brandIconUrl(brand, 512) ?? logo ?? "/apple-touch-icon.png" },
    // No iPhone/iPad: "Adicionar à Tela de Início" abre como app.
    appleWebApp: { capable: true, title: brand.shortName, statusBarStyle: "default" },
  };
}

export async function generateViewport(): Promise<Viewport> {
  const brand = await loadBrand();
  return { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: brand.color === DEFAULT_BRAND_COLOR ? "#172a46" : brandPalette(brand.color).light["--brand-deep"] };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const brand = await loadBrand();
  const modules = await loadModules();
  const initial = toPublicBrand(brand);
  // data-skin e data-compose: o visual do Portal; os estilos em premium-skin.css e studio*.css partem deles.
  return (
    <html lang="pt-BR" data-skin="premium" data-compose="nova" data-season={currentSeason() ?? undefined} suppressHydrationWarning>
      {/* Aplica o tema (claro/escuro) antes de desenhar, para não piscar; as cores da marca vêm junto. */}
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
        {/* Fase sazonal (Natal) pelo dia de Brasília, também antes de desenhar; fora do período não muda nada. */}
        <script dangerouslySetInnerHTML={{ __html: SEASON_BOOT_SCRIPT }} />
        <style id={BRAND_STYLE_ID} dangerouslySetInnerHTML={{ __html: themeCss(brand) }} />
      </head>
      <body><BrandProvider initial={initial}><ModulesProvider initial={modules}>{children}</ModulesProvider></BrandProvider><PwaRegister /><SeasonSync /><ModalAccessibility /><ConfirmHost /></body>
    </html>
  );
}
