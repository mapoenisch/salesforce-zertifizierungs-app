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

test("Pages-Deployment liefert den Service Worker mit aus", () => {
  assert.match(fs.readFileSync(".github/workflows/pages.yml", "utf8"), /sfz_app\/sw\.js/);
});
