import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const root = "sfz_app";
const sw = fs.readFileSync(path.join(root, "sw.js"), "utf8");
const listed = [...sw.matchAll(/^  "([^"]+)",?$/gm)].map((m) => m[1]);

test("Offline-Liste enthält jede ausgelieferte Datei", () => {
  const served = ["index.html", "app.js", "styles.css", ...["assets", "data", "js"].flatMap((dir) =>
    fs.readdirSync(path.join(root, dir), { recursive: true, withFileTypes: true })
      .filter((f) => f.isFile() && !f.name.startsWith("."))
      .map((f) => path.relative(root, path.join(f.parentPath, f.name))))];
  assert.deepEqual(listed.filter((f) => f !== "./").sort(), served.sort());
});

test("Offline-Speicher trägt die Inhaltsversion", () => {
  const { contentVersion } = JSON.parse(fs.readFileSync(path.join(root, "data/manifest.json"), "utf8"));
  assert.match(sw, new RegExp(`const CONTENT_VERSION = "${contentVersion.replaceAll(".", "\\.")}";`));
});

test("Pages-Deployment stempelt jede Fassung", () => {
  const workflow = fs.readFileSync(".github/workflows/pages.yml", "utf8");
  const [, search] = workflow.match(/sed -i "s\/(.+?)\/.*GITHUB_SHA.*" _site\/sw\.js/) || [];
  assert.ok(search && sw.includes(search.replaceAll('\\"', '"')), "sed-Muster passt nicht zu sw.js");
});

test("Pages-Deployment liefert den Service Worker mit aus", () => {
  assert.match(fs.readFileSync(".github/workflows/pages.yml", "utf8"), /sfz_app\/sw\.js/);
});
