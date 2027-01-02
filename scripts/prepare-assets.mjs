import { cp, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
const from = new URL("../node_modules/pdfjs-dist/", import.meta.url);
const to = new URL("../src/public/pdfjs/", import.meta.url);
await mkdir(to, { recursive: true });
for (const path of ["cmaps", "standard_fonts", "wasm", "iccs", "LICENSE"]) {
  await cp(
    fileURLToPath(new URL(path, from)),
    fileURLToPath(new URL(path, to)),
    {
      recursive: true,
    },
  );
}
