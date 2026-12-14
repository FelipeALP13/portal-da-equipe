import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_WALLPAPER, PHOTO_VEIL_DEFAULT, SEASONAL_WALLPAPERS, clampVeil, isChatPhotoUrl, effectiveWallpaper, parseSeasonWallpaper, parseWallpaper, wallpaperPresets, wallpaperStyle } from "../app/chat-wallpaper.ts";

const photo = "/api/media?key=media%2Fchat%2F1b2c3d4e-aaaa-bbbb-cccc-1234567890ab.jpg";

test("fundo guardado é lido com segurança", () => {
  assert.deepEqual(parseWallpaper(null), DEFAULT_WALLPAPER);
  assert.deepEqual(parseWallpaper("não é json"), DEFAULT_WALLPAPER);
  assert.deepEqual(parseWallpaper(JSON.stringify({ kind: "preset", id: "pontos" })), { kind: "preset", id: "pontos" });
  assert.deepEqual(parseWallpaper(JSON.stringify({ kind: "preset", id: "inventado" })), DEFAULT_WALLPAPER);
  // O fundo de Natal é aceito e guardado o ano todo; só a escolha na janela é que depende do período.
  assert.deepEqual(parseWallpaper(JSON.stringify({ kind: "preset", id: "natal" })), { kind: "preset", id: "natal" });
  assert.deepEqual(parseWallpaper(JSON.stringify({ kind: "photo", url: photo, veil: 200 })), { kind: "photo", url: photo, veil: 90 });
});

test("foto só do próprio Portal", () => {
  assert.ok(isChatPhotoUrl(photo));
  assert.ok(isChatPhotoUrl("/api/media?key=media/chat/abc.png"));
  assert.ok(!isChatPhotoUrl("https://outro-site.example/foto.jpg"));
  assert.ok(!isChatPhotoUrl("/api/media?key=media%2Fprofiles%2Fabc.png"), "foto de perfil de outra pessoa não vira fundo");
  assert.ok(!isChatPhotoUrl('/api/media?key=media/chat/a.png") , url("x'), "sem escapar do CSS");
  assert.deepEqual(parseWallpaper(JSON.stringify({ kind: "photo", url: "javascript:alert(1)" })), DEFAULT_WALLPAPER);
});

test("véu da foto fica entre 50% e 90%", () => {
  assert.equal(clampVeil(10), 50);
  assert.equal(clampVeil("abc"), PHOTO_VEIL_DEFAULT);
  assert.equal(clampVeil(72.4), 72);
  assert.equal(wallpaperStyle({ kind: "preset", id: "liso" }), undefined);
  assert.match(wallpaperStyle({ kind: "photo", url: photo, veil: 70 })!.backgroundImage, /70%.*url\("\/api\/media/);
});

test("fundo sazonal existe na lista e não tem estilo próprio de foto", () => {
  assert.deepEqual([...SEASONAL_WALLPAPERS], ["natal"]);
  assert.ok(wallpaperPresets.some((preset) => preset.id === "natal" && preset.label === "Natal"));
  assert.equal(wallpaperStyle({ kind: "preset", id: "natal" }), undefined);
});

test("no período o Natal vale para todos, até para quem tinha foto; a escolha feita no período é a que fica", () => {
  const usual = { kind: "photo" as const, url: photo, veil: 70 };
  assert.deepEqual(effectiveWallpaper(usual, null, "natal-2026"), { kind: "preset", id: "natal" });
  const chosen = { cycle: "natal-2026", wallpaper: { kind: "preset" as const, id: "pontos" as const } };
  assert.deepEqual(effectiveWallpaper(usual, chosen, "natal-2026"), chosen.wallpaper);
  assert.deepEqual(effectiveWallpaper(usual, chosen, "natal-2027"), { kind: "preset", id: "natal" }, "escolha de outro ciclo não vale");
  assert.deepEqual(effectiveWallpaper(usual, chosen, null), usual, "sem tema volta a escolha de sempre");
});

test("a escolha do período é lida com segurança", () => {
  assert.equal(parseSeasonWallpaper(null), null);
  assert.equal(parseSeasonWallpaper("x"), null);
  assert.equal(parseSeasonWallpaper(JSON.stringify({ cycle: "../x", wallpaper: {} })), null);
  assert.deepEqual(parseSeasonWallpaper(JSON.stringify({ cycle: "natal-2026", wallpaper: { kind: "preset", id: "liso" } })), { cycle: "natal-2026", wallpaper: { kind: "preset", id: "liso" } });
});
