// Copies sql.js's WASM binary into public/ so the browser fetches it as a plain
// static file. This keeps the binary out of the bundler entirely: no `?url`
// import of a node_modules subpath, which some Vite/Rolldown versions try to
// parse as JavaScript ("Failed to parse source for import analysis").
//
// Run automatically by `postinstall` and `prebuild`.
import { copyFile, mkdir, stat } from "node:fs/promises";
import { dirname, join } from "node:path";

// sql.js does not export ./package.json, so locate the installed package by path.
const source = join(process.cwd(), "node_modules", "sql.js", "dist", "sql-wasm.wasm");
const target = join(process.cwd(), "public", "sql-wasm.wasm");

await mkdir(dirname(target), { recursive: true });

const existing = await stat(target).catch(() => null);
const src = await stat(source);
if (existing && existing.size === src.size) {
  console.log(`sql-wasm.wasm already in public/ (${src.size} bytes)`);
} else {
  await copyFile(source, target);
  console.log(`copied sql-wasm.wasm -> public/ (${src.size} bytes)`);
}
