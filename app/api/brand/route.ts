// Marca da empresa (white label). Leitura pública da versão publicada (o login precisa); o rascunho, as
// versões e qualquer alteração são só de administradores. Nada muda para a equipe antes de "publicar".
import { getDb } from "../../../db";
import { getSessionMember } from "../../auth-session";
import { hasTrustedOrigin } from "../../request-security";
import { readJsonBody } from "../../api-input";
import { auditDenied, writeAudit } from "../../audit";
import { fileStore, fileStoreOrNull } from "../../file-store";
import { loadBrand, loadDraft, loadVersions, saveBrand, saveDraft, saveVersions } from "../../brand-store";
import { BRAND_COLORS, BRAND_TEXTS, DEFAULT_BRAND, LOGIN_TEXTS, brandFiles, brandInputError, brandValues, isBrandLogoKey, parseBrand, toPublicBrand, type Brand, type BrandVersion } from "../../brand-theme";

type Db = ReturnType<typeof getDb>;

const MAX_LOGO_BYTES = 1024 * 1024;
const MAX_ICON_BYTES = 512 * 1024;
const LOGO_TYPES: Record<string, { extension: string; valid: (b: Uint8Array) => boolean }> = {
  "image/png": { extension: "png", valid: (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 },
  "image/jpeg": { extension: "jpg", valid: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  "image/webp": { extension: "webp", valid: (b) => String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WEBP" },
};
const SLOTS = { logo: "logoKey", logoDark: "logoDarkKey", favicon: "faviconKey", loginImage: "loginImageKey" } as const;
type Slot = keyof typeof SLOTS;
const slotNames: Record<Slot, string> = { logo: "o logo", logoDark: "o logo para fundo escuro", favicon: "o ícone da aba", loginImage: "a imagem da tela de entrada" };

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

async function serve(key: string | null, cache: string) {
  const object = key ? await fileStoreOrNull()?.get(key) : null;
  if (!object) return new Response(null, { status: 404 });
  return new Response(object.body, {
    headers: {
      "Content-Type": object.contentType ?? "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Cache-Control": cache,
    },
  });
}

/** O que a tela de Marca mostra: publicada, rascunho e versões. */
async function manage(db: Db) {
  const [published, draft, versions] = await Promise.all([loadBrand(db), loadDraft(db), loadVersions(db)]);
  return { published, draft, versions };
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const file = params.get("file");
  if (file !== null || params.has("manage")) {
    const db = getDb();
    const member = await getSessionMember(db);
    if (!member?.active) return json({ error: "Entre com seu usuário e senha para acessar o sistema." }, 401);
    if (member.role !== "admin") {
      await auditDenied(db, member, "Ver o rascunho da marca");
      return json({ error: "Só administradores mudam a marca do Portal." }, 403);
    }
    const state = await manage(db);
    if (file === null) return json(state);
    // Prévia do rascunho e das versões: só arquivos que a marca referencia.
    const known = brandFiles([state.published, state.draft, ...state.versions.map((version) => version.brand)]);
    return serve(isBrandLogoKey(file) && known.has(file) ? file : null, "private, no-store");
  }

  const brand = await loadBrand();
  const icon = params.get("icon");
  const logo = params.get("logo");
  const favicon = params.get("favicon");
  const login = params.get("login");
  if (!logo && !favicon && !login && icon !== "512" && icon !== "192") return json({ brand: toPublicBrand(brand) });
  // Só o que está publicado (nunca outro arquivo do armazenamento). O endereço muda quando o arquivo muda.
  const key = icon === "512" ? brand.iconKey : icon === "192" ? brand.iconSmallKey : favicon ? brand.faviconKey : login ? brand.loginImageKey : logo === "dark" ? brand.logoDarkKey : brand.logoKey;
  return serve(key, "public, max-age=86400");
}

/** Apaga o que deixou de ser usado pela publicada, pelo rascunho e pelas versões guardadas. */
async function removeUnused(db: Db, before: Set<string>) {
  const state = await manage(db);
  const used = brandFiles([state.published, state.draft, ...state.versions.map((version) => version.brand)]);
  for (const key of before) if (!used.has(key)) await fileStoreOrNull()?.delete(key).catch((error) => console.error("brand file delete failed", error));
}

const filesOf = (state: { published: Brand; draft: Brand | null; versions: BrandVersion[] }) => brandFiles([state.published, state.draft, ...state.versions.map((version) => version.brand)]);

export async function POST(request: Request) {
  try {
    if (!hasTrustedOrigin(request)) return json({ error: "Origem da solicitação não autorizada." }, 403);
    const db = getDb();
    const member = await getSessionMember(db);
    if (!member?.active) return json({ error: "Entre com seu usuário e senha para acessar o sistema." }, 401);
    if (member.role !== "admin") {
      await auditDenied(db, member, "Mudar a marca");
      return json({ error: "Só administradores mudam a marca do Portal." }, 403);
    }
    const state = await manage(db);
    const files = filesOf(state);
    /** O que está sendo editado: o rascunho, ou uma cópia da publicada. */
    const editing = state.draft ?? state.published;

    const keep = async (draft: Brand) => {
      await saveDraft(db, draft);
      await removeUnused(db, files);
      return json(await manage(db));
    };

    // Enviar uma imagem (formulário com o arquivo): entra só no rascunho.
    if ((request.headers.get("content-type") ?? "").includes("multipart/form-data")) {
      if (Number(request.headers.get("content-length") ?? 0) > MAX_LOGO_BYTES + 2 * MAX_ICON_BYTES + 64 * 1024) return json({ error: "A imagem pode ter até 1 MB." }, 413);
      const form = await request.formData();
      const file = form.get("file");
      const slot = String(form.get("slot") ?? "logo") as Slot;
      if (!(file instanceof File) || !Object.hasOwn(SLOTS, slot)) return json({ error: "Escolha uma imagem." }, 400);
      const type = LOGO_TYPES[file.type];
      if (!type) return json({ error: "Use uma imagem em PNG, JPG ou WebP." }, 400);
      if (file.size > MAX_LOGO_BYTES) return json({ error: "A imagem pode ter até 1 MB." }, 400);
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (!type.valid(bytes)) return json({ error: "O conteúdo do arquivo não é uma imagem válida." }, 400);
      const next: Brand = { ...editing, [SLOTS[slot]]: `media/brand/${crypto.randomUUID()}.${type.extension}` };
      // Ícones de instalar (PNG quadrados gerados no navegador a partir do logo principal).
      if (slot === "logo") {
        next.iconKey = null;
        next.iconSmallKey = null;
        for (const [field, target] of [["icon512", "iconKey"], ["icon192", "iconSmallKey"]] as const) {
          const iconFile = form.get(field);
          if (!(iconFile instanceof File) || iconFile.type !== "image/png" || iconFile.size > MAX_ICON_BYTES) continue;
          const iconBytes = new Uint8Array(await iconFile.arrayBuffer());
          if (!LOGO_TYPES["image/png"].valid(iconBytes)) continue;
          const iconKey = `media/brand/${crypto.randomUUID()}.png`;
          await fileStore().put(iconKey, iconBytes, "image/png");
          next[target] = iconKey;
        }
      }
      await fileStore().put(next[SLOTS[slot]]!, bytes, file.type);
      return keep(next);
    }

    const body = await readJsonBody(request);
    if (body instanceof Response) return body;

    if (body.action === "saveDraft") {
      const problem = brandInputError(body);
      if (problem) return json({ error: problem }, 400);
      const texts = Object.fromEntries([...BRAND_TEXTS, ...LOGIN_TEXTS, ...BRAND_COLORS].map((key) => [key, body[key] ?? ""]));
      return keep(parseBrand(JSON.stringify({ ...editing, ...texts, name: body.name, shortName: body.shortName || body.name, tagline: body.tagline, color: body.color, poweredBy: body.poweredBy === true, fontBody: body.fontBody, fontTitle: body.fontTitle, radius: body.radius, loginLamp: body.loginLamp !== false, loginSerif: body.loginSerif !== false })));
    }
    if (body.action === "removeFile") {
      const slot = String(body.slot ?? "") as Slot;
      if (!Object.hasOwn(SLOTS, slot)) return json({ error: `Escolha o que remover (${Object.values(slotNames).join(", ")}).` }, 400);
      return keep({ ...editing, [SLOTS[slot]]: null, ...(slot === "logo" ? { iconKey: null, iconSmallKey: null } : {}) });
    }
    if (body.action === "reset") return keep({ ...DEFAULT_BRAND });
    if (body.action === "restore") {
      const version = state.versions.find((entry) => entry.id === body.versionId);
      if (!version) return json({ error: "Versão não encontrada." }, 404);
      return keep({ ...version.brand });
    }
    if (body.action === "discard") {
      await saveDraft(db, null);
      await removeUnused(db, files);
      return json(await manage(db));
    }
    if (body.action === "publish") {
      if (!state.draft) return json({ error: "Não há alterações para publicar." }, 400);
      const saved = await saveBrand(db, state.draft);
      const now = new Date().toISOString();
      // Na primeira publicação, a marca que já estava no ar também vira uma versão, para dar para voltar.
      const earlier = state.versions.length ? state.versions : [{ id: crypto.randomUUID(), at: state.published.updatedAt ?? now, by: "Antes do histórico", brand: state.published }];
      await saveVersions(db, [{ id: crypto.randomUUID(), at: now, by: member.name, brand: saved }, ...earlier]);
      await saveDraft(db, null);
      await removeUnused(db, files);
      await writeAudit(db, { actorUserId: member.userId, actorName: member.name, action: "brand_updated", targetType: "brand", details: "Marca publicada", before: brandValues(state.published), after: brandValues(saved) }).catch((error) => console.error("audit log failed", error));
      return json({ ...(await manage(db)), brand: toPublicBrand(saved) });
    }
    return json({ error: "Ação desconhecida." }, 400);
  } catch (error) {
    console.error("brand request failed", error);
    return json({ error: "Não foi possível salvar a marca agora." }, 500);
  }
}
