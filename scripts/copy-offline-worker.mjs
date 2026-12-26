import { copyFile } from "node:fs/promises";
await copyFile(new URL("../src/offline/service-worker.js", import.meta.url), new URL("../dist/sw.js", import.meta.url));
console.log("Copied standalone offline worker to dist/sw.js");
