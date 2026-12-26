import { createHash } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../dist/", import.meta.url));
const files = [];
async function walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) await walk(path);
    else if (entry.isFile() && entry.name !== "precache-manifest.json") files.push(`/${relative(root, path).split(sep).join("/")}`);
  }
}
await walk(root);
files.push("/precache-manifest.json");
files.sort();
const hash = createHash("sha256");
for (const path of files) { hash.update(path); if (path !== "/precache-manifest.json") hash.update(await readFile(join(root, path.slice(1)))); }
const revision = hash.digest("hex").slice(0, 20);
await writeFile(join(root, "precache-manifest.json"), `${JSON.stringify({ revision, files }, null, 2)}\n`);
console.log(`Wrote ${files.length} precache entries (${revision})`);
