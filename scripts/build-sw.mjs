import { readdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";

const dist = new URL("../dist/", import.meta.url);
async function list(directory, prefix = "") {
  const entries = await readdir(directory, { withFileTypes: true });
  const paths = [];
  for (const entry of entries) {
    const relative = prefix + entry.name;
    if (entry.isDirectory()) {
      paths.push(
        ...(await list(new URL(entry.name + "/", directory), relative + "/")),
      );
    } else if (
      entry.name !== "sw.js" &&
      !/(^|\/)(LICENSE[^/]*|README[^/]*)$/i.test(relative) &&
      !relative.endsWith(".map")
    ) {
      paths.push(relative);
    }
  }
  return paths;
}
const paths = (await list(dist)).sort();
const template = await readFile(
  new URL("./sw-template.js", import.meta.url),
  "utf8",
);
const hash = createHash("sha256").update(template);
for (const path of paths)
  hash.update(path).update(await readFile(new URL(path, dist)));
const version = hash.digest("hex").slice(0, 16);
const worker = template
  .replace("__CACHE_VERSION__", JSON.stringify(version))
  .replace("__PRECACHE_FILES__", JSON.stringify(paths));
await writeFile(new URL("sw.js", dist), worker);
console.log(`Offline cache: ${paths.length} files, version ${version}`);
