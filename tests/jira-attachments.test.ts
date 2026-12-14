import assert from "node:assert/strict";
import test from "node:test";
import { parseAttachments, safeJiraRedirect } from "../app/jira.ts";

test("lê os anexos do item, do mais antigo para o mais novo", () => {
  const list = parseAttachments({ fields: { attachment: [
    { id: "20", filename: "erro.png", mimeType: "image/png", size: 1500, created: "2026-12-02T10:00:00.000-0300", author: { displayName: "Ana Souza" } },
    { id: 10, filename: "log.txt", size: "90", created: "2026-12-01T10:00:00.000-0300" },
    { id: "../../x", filename: "ruim" },
  ] } });
  assert.deepEqual(list.map((item) => [item.id, item.fileName, item.size, item.author]), [["10", "log.txt", 90, "Jira"], ["20", "erro.png", 1500, "Ana Souza"]]);
  assert.deepEqual(parseAttachments(null), []);
  assert.deepEqual(parseAttachments({ fields: {} }), []);
});

test("o redirecionamento do arquivo só vale em https ou no endereço da própria conta", () => {
  const base = "https://exemplo.atlassian.net";
  assert.equal(safeJiraRedirect("https://api.media.atlassian.com/file/1?token=x", base), "https://api.media.atlassian.com/file/1?token=x");
  assert.equal(safeJiraRedirect("/secure/1", base), "https://exemplo.atlassian.net/secure/1");
  assert.equal(safeJiraRedirect("http://outro.example/1", base), null);
  assert.equal(safeJiraRedirect("javascript:alert(1)", base), null);
  assert.equal(safeJiraRedirect(null, base), null);
  assert.equal(safeJiraRedirect("/media/1", "http://127.0.0.1:5299"), "http://127.0.0.1:5299/media/1");
});
