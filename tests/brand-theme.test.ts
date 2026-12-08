import { test } from "node:test";
import assert from "node:assert/strict";
import { themeCss, DEFAULT_BRAND, brandCss, brandIconUrl, brandInputError, brandPalette, contrast, isBrandLogoKey, parseBrand, toPublicBrand, parseVersions, brandFiles } from "../app/brand-theme.ts";

test("marca padrão não injeta CSS (visual idêntico ao original)", () => {
  assert.equal(brandCss(DEFAULT_BRAND.color), "");
  assert.equal(brandCss("#2F6FED"), "");
});

test("cor da empresa gera tokens claros e escuros legíveis", () => {
  for (const color of ["#0f766e", "#be123c", "#facc15", "#000000", "#ffffff", "#7c3aed"]) {
    const { light, dark } = brandPalette(color);
    assert.ok(contrast(light["--brand-text"], "#ffffff") >= 4.5, `texto claro legível para ${color}`);
    assert.ok(contrast(dark["--brand-text"], "#1a2028") >= 4.5, `texto escuro legível para ${color}`);
    assert.ok(contrast(light["--on-brand"], light["--brand"]) >= 3, `texto do botão legível para ${color}`);
  }
  assert.equal(brandPalette("#facc15").light["--on-brand"], "#101828");
  assert.equal(brandPalette("#0f766e").light["--on-brand"], "#ffffff");
  const css = brandCss("#0f766e");
  assert.match(css, /^html:root\{--brand:#0f766e;/);
  assert.match(css, /html\[data-theme="dark"\]:root\{--brand-text:/);
});

test("marca salva inválida volta ao padrão, sem HTML", () => {
  assert.deepEqual(parseBrand("não é json"), DEFAULT_BRAND);
  const brand = parseBrand(JSON.stringify({ name: "  <b>Hermanos</b>  ", color: "vermelho", logoKey: "secrets/encryption-key-v1", tagline: "x".repeat(90) }));
  assert.equal(brand.name, "bHermanos/b");
  assert.equal(brand.color, DEFAULT_BRAND.color);
  assert.equal(brand.logoKey, null);
  assert.equal(brand.tagline.length, 40);
  assert.equal(brand.shortName, DEFAULT_BRAND.shortName);
});

test("só aceita logo da pasta da marca", () => {
  assert.ok(isBrandLogoKey("media/brand/0f8b5a2e-1c2d-4e5f-8a9b-0c1d2e3f4a5b.png"));
  assert.ok(!isBrandLogoKey("media/profiles/0f8b5a2e-1c2d-4e5f-8a9b-0c1d2e3f4a5b.png"));
  assert.ok(!isBrandLogoKey("media/brand/../secrets/x.png"));
  assert.ok(!isBrandLogoKey("media/brand/0f8b5a2e-1c2d-4e5f-8a9b-0c1d2e3f4a5b.svg"));
});

test("validação do formulário", () => {
  assert.equal(brandInputError({ name: "Hermanos", color: "#123abc" }), null);
  assert.match(brandInputError({ name: "H", color: "#123abc" }) ?? "", /nome/);
  assert.match(brandInputError({ name: "Hermanos", color: "123abc" }) ?? "", /cor/);
  assert.match(brandInputError({ name: "Hermanos", shortName: "x".repeat(30), color: "#123abc" }) ?? "", /curto/);
});

test("ícones de instalar: só chaves da marca, endereço muda quando o ícone muda", () => {
  const key = "media/brand/0f1e2d3c-4b5a-6978-8796-a5b4c3d2e1f0.png";
  const brand = parseBrand(JSON.stringify({ iconKey: key, iconSmallKey: "secrets/encryption-key-v1" }));
  assert.equal(brand.iconKey, key);
  assert.equal(brand.iconSmallKey, null);
  assert.equal(brandIconUrl(brand, 512), "/api/brand?icon=512&v=0f1e2d3c");
  assert.equal(brandIconUrl(brand, 192), null);
  assert.equal(brandIconUrl(DEFAULT_BRAND, 512), null);
});

test("marca: campos novos têm padrão vazio e só aceitam o que é válido", () => {
  const brand = parseBrand(JSON.stringify({ name: "Clínica Modelo", supportEmail: "ajuda@exemplo.test", poweredBy: "sim", logoDarkKey: "../x" }));
  assert.deepEqual([brand.supportEmail, brand.footerText, brand.poweredBy, brand.logoDarkKey], ["ajuda@exemplo.test", "", false, null]);
  const base = { name: "Clínica Modelo", color: "#2f6fed" };
  assert.equal(brandInputError(base), null);
  assert.match(brandInputError({ ...base, supportEmail: "ana" })!, /e-mail/);
  assert.match(brandInputError({ ...base, siteUrl: "javascript:alert(1)" })!, /http/);
});

test("marca: a versão pública não leva as chaves dos arquivos, e as versões guardam os arquivos em uso", () => {
  const key = (name: string) => `media/brand/${name}-0000-0000-0000-000000000000.png`;
  const brand = parseBrand(JSON.stringify({ logoKey: key("0f1e2d3c"), logoDarkKey: key("aaaaaaaa") }));
  const shown = toPublicBrand(brand);
  assert.equal(JSON.stringify(shown).includes("media/brand"), false);
  assert.equal(shown.logoDarkUrl, "/api/brand?logo=dark&v=aaaaaaaa");
  const versions = parseVersions(JSON.stringify([{ id: "1", at: "x", by: "Ana", brand: { faviconKey: key("bbbbbbbb") } }, null, { sem: "id" }]));
  assert.equal(versions.length, 1);
  assert.deepEqual([...brandFiles([brand, null, versions[0].brand])].length, 3);
});

test("aparência: tudo no padrão não gera CSS; escolhas viram tokens nos dois temas", () => {
  assert.equal(themeCss(DEFAULT_BRAND), "");
  const css = themeCss(parseBrand(JSON.stringify({ bgLight: "#fdf6ec", surfaceDark: "#14100c", successColor: "#0a6b3d", radius: "square", fontBody: "space", fontTitle: "inter" })));
  assert.match(css, /:not\(\[data-theme="dark"\]\)\{--canvas:#fdf6ec;--success-text:#0a6b3d/);
  assert.match(css, /\[data-theme="dark"\]\{--surface:#14100c/);
  assert.match(css, /--radius:3px/);
  assert.match(css, /.modal[^{]*{border-radius:6px}/);
  assert.match(css, /--font-display:"Inter Variable"/);
  assert.match(css, /body[^{]*\{font-family:"Space Grotesk Variable"/);
  assert.equal(parseBrand(JSON.stringify({ fontBody: "comic", radius: "x", bgLight: "red;}" })).fontBody, "inter");
  assert.equal(themeCss(parseBrand(JSON.stringify({ bgLight: "red;}body{" }))), "");
});

test("aparência: contraste ruim impede salvar", () => {
  const base = { name: "Clínica Modelo", color: "#2f6fed" };
  assert.equal(brandInputError({ ...base, bgLight: "#f4f1ea", surfaceDark: "#10141c", dangerColor: "#9b1c1c", loginBackground: "#101830" }), null);
  assert.match(brandInputError({ ...base, bgLight: "#555555" })!, /fundo do tema claro/);
  assert.match(brandInputError({ ...base, surfaceDark: "#d0d0d0" })!, /cartões do tema escuro/i);
  assert.match(brandInputError({ ...base, warningColor: "#ffd000" })!, /alerta/);
  assert.match(brandInputError({ ...base, loginBackground: "#eeeeee" })!, /entrada/);
  assert.match(brandInputError({ ...base, loginColor: "#ffe066" })!, /botão/);
});
