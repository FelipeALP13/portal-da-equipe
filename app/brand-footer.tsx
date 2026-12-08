"use client";

// Rodapé da marca (tela de entrada, Ajuda e a prévia da tela Marca): suporte, links e textos configurados.
import { useBrand, type PublicBrand } from "./brand-context";
import { DEFAULT_BRAND, isWebUrl } from "./brand-theme";

export function BrandFooter({ brand: given, className = "brand-footer" }: { brand?: PublicBrand; className?: string }) {
  const current = useBrand().brand;
  const brand = given ?? current;
  const links = [
    brand.supportEmail && { label: brand.supportEmail, href: `mailto:${brand.supportEmail}` },
    brand.supportPhone && { label: brand.supportPhone, href: `tel:${brand.supportPhone.replace(/[^\d+]/g, "")}` },
    brand.supportUrl && isWebUrl(brand.supportUrl) && { label: "Suporte", href: brand.supportUrl },
    brand.siteUrl && isWebUrl(brand.siteUrl) && { label: "Site", href: brand.siteUrl },
  ].filter((link): link is { label: string; href: string } => Boolean(link));
  const lines = [brand.tradeName, brand.footerText].filter(Boolean).join(" · ");
  if (!links.length && !lines && !brand.poweredBy) return null;
  return <footer className={className}>
    {links.length > 0 && <p>{links.map((link) => <a key={link.href} href={link.href} {...(link.href.startsWith("http") ? { target: "_blank", rel: "noreferrer" } : {})}>{link.label}</a>)}</p>}
    {lines && <p>{lines}</p>}
    {brand.poweredBy && <p>Feito com {DEFAULT_BRAND.name}</p>}
  </footer>;
}
