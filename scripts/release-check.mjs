import { createHash } from "node:crypto";
import { access, stat } from "node:fs/promises";
import { basename, resolve } from "node:path";
import { createReadStream } from "node:fs";

const args = process.argv.slice(2);
if (!args.length) {
  console.error("Usage: node scripts/release-check.mjs <artifact> [artifact ...]");
  process.exit(2);
}
const allowed = /\.(apk|aab|ipa|dmg|appimage|msi|exe|zip)$/i;
let failed = false;
for (const arg of args) {
  const path = resolve(arg);
  try {
    if (!allowed.test(path)) throw new Error("unsupported artifact extension");
    await access(path);
    const info = await stat(path);
    if (!info.isFile() || info.size === 0) throw new Error("artifact is empty or not a file");
    const hash = createHash("sha256");
    for await (const chunk of createReadStream(path)) hash.update(chunk);
    const digest = hash.digest("hex");
    console.log(`${basename(path)}\t${info.size}\t${digest}`);
  } catch (error) {
    failed = true;
    console.error(`${arg}\tFAILED\t${error instanceof Error ? error.message : String(error)}`);
  }
}
if (failed) process.exit(1);
