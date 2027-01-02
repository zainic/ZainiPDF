import { cp, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
const root = new URL("../", import.meta.url);
for (const path of ["assets", "pdfjs", "icons"]) {
  await rm(new URL(path, root), { recursive: true, force: true });
}
for (const path of [
  "index.html",
  "assets",
  "pdfjs",
  "icons",
  "manifest.webmanifest",
  "sw.js",
]) {
  await cp(
    fileURLToPath(new URL("dist/" + path, root)),
    fileURLToPath(new URL(path, root)),
    { recursive: true },
  );
}
await writeFile(new URL(".nojekyll", root), "");
