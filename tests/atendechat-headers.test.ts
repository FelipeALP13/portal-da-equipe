import { test } from "node:test";
import assert from "node:assert/strict";
import { frameAllow, frameOrigin, FRAME_SANDBOX, frameUrlAllowed, permissionsPolicy, withFrameSrc, workerCsp } from "../app/atendechat-headers.ts";

test("cabeçalhos: origem só http(s) sem caminho, usuário ou senha", () => {
  assert.equal(frameOrigin("http://localhost:3000/qualquer/coisa?x=1"), "http://localhost:3000");
  assert.equal(frameOrigin("https://atendimento.exemplo.com.br/"), "https://atendimento.exemplo.com.br");
  for (const bad of ["", null, undefined, "ftp://x", "javascript:alert(1)", "http://u:p@x", "localhost:3000", "data:text/html,x"]) assert.equal(frameOrigin(bad), "");
});

test("cabeçalhos: o endereço salvo só abre se a origem for a liberada pelo ambiente", () => {
  assert.equal(frameUrlAllowed("http://localhost:3000/", "http://localhost:3000"), true);
  assert.equal(frameUrlAllowed("http://localhost:3000/tickets?a=1", "http://localhost:3000/"), true);
  assert.equal(frameUrlAllowed("https://atendimento.exemplo.com.br/", "http://localhost:3000"), false);
  assert.equal(frameUrlAllowed("http://localhost:3001/", "http://localhost:3000"), false);
  assert.equal(frameUrlAllowed("http://localhost:3000/", ""), false);
  assert.equal(frameUrlAllowed("lixo", "http://localhost:3000"), false);
});

test("cabeçalhos: o Portal continua sem poder ser embutido; frame-src só com a origem configurada", () => {
  assert.equal(workerCsp(""), "frame-ancestors 'none'; object-src 'none'; base-uri 'self'");
  assert.equal(workerCsp("http://localhost:3000"), "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; frame-src http://localhost:3000");
  for (const origin of ["", "http://localhost:3000"]) assert.match(workerCsp(origin), /frame-ancestors 'none'/);
});

test("cabeçalhos: a política do next.config ganha frame-src sem perder nada, e não duplica", () => {
  const next = "default-src 'self'; script-src 'self' 'unsafe-inline'; frame-ancestors 'none'";
  assert.equal(withFrameSrc(next, "http://localhost:3000"), `${next}; frame-src http://localhost:3000`);
  assert.equal(withFrameSrc(`${next};`, "http://localhost:3000"), `${next}; frame-src http://localhost:3000`);
  assert.equal(withFrameSrc(next, ""), next);
  assert.equal(withFrameSrc(`${next}; frame-src 'none'`, "http://localhost:3000"), `${next}; frame-src 'none'`);
  assert.equal(withFrameSrc(null, "http://localhost:3000"), workerCsp("http://localhost:3000"));
  assert.match(withFrameSrc(next, "http://localhost:3000"), /frame-ancestors 'none'/);
});

test("cabeçalhos: câmera, microfone e área de transferência passam para a origem do AtendeChat só quando configurada", () => {
  assert.equal(permissionsPolicy(""), "camera=(self), microphone=(self), display-capture=(self), geolocation=(), payment=()");
  const withOrigin = permissionsPolicy("http://localhost:3000");
  assert.match(withOrigin, /camera=\(self "http:\/\/localhost:3000"\)/);
  assert.match(withOrigin, /microphone=\(self "http:\/\/localhost:3000"\)/);
  assert.match(withOrigin, /clipboard-write=\(self "http:\/\/localhost:3000"\)/);
  assert.match(withOrigin, /geolocation=\(\)/);
  assert.equal(frameAllow(""), "");
  assert.equal(frameAllow("http://localhost:3000"), "microphone http://localhost:3000; camera http://localhost:3000; clipboard-write http://localhost:3000");
});

test("moldura: sandbox sem navegação do topo e sem tipo de acesso a mais", () => {
  assert.doesNotMatch(FRAME_SANDBOX, /allow-top-navigation/);
  assert.doesNotMatch(FRAME_SANDBOX, /allow-modals|allow-downloads|allow-orientation|allow-pointer-lock|allow-presentation/);
  for (const token of ["allow-scripts", "allow-same-origin", "allow-forms", "allow-popups-to-escape-sandbox"]) assert.match(FRAME_SANDBOX, new RegExp(token));
});
