import { rm, mkdir, copyFile } from "node:fs/promises";
import { resolve } from "node:path";

const root = resolve(import.meta.dir, "..");
const distDir = resolve(root, "dist");
const srcDir = resolve(root, "src");

async function copyStatic(file) {
  await copyFile(resolve(srcDir, file), resolve(distDir, file));
}

async function build() {
  await rm(distDir, { recursive: true, force: true });
  await mkdir(distDir, { recursive: true });

  const result = await Bun.build({
    entrypoints: [
      resolve(srcDir, "background.js"),
      resolve(srcDir, "popup.js"),
      resolve(srcDir, "contentScript.js")
    ],
    outdir: distDir,
    format: "esm",
    target: "browser",
    splitting: false,
    minify: false
  });

  if (!result.success) {
    console.error(result.logs);
    process.exit(1);
  }

  await copyStatic("manifest.json");
  await copyStatic("popup.html");
  await copyStatic("popup.css");
}

await build();
