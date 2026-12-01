// Copies the Tesseract (OCR) engine and English language data from
// node_modules into public/tesseract so the app serves them itself
// (no third-party CDN). Runs automatically before `dev` and `build`.
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const out = join(process.cwd(), "public", "tesseract");
mkdirSync(join(out, "lang"), { recursive: true });

const pkgDir = (name) => dirname(require.resolve(`${name}/package.json`));
const files = [
  [join(pkgDir("tesseract.js"), "dist", "worker.min.js"), join(out, "worker.min.js")],
  ...["tesseract-core-lstm.wasm.js", "tesseract-core-simd-lstm.wasm.js", "tesseract-core-relaxedsimd-lstm.wasm.js"].map(
    (file) => [join(pkgDir("tesseract.js-core"), file), join(out, file)]
  ),
];
// Language data is stored uncompressed so hosts that treat .gz specially
// (adding Content-Encoding) can't break it; transfer compression still applies.
const lang = join(pkgDir("@tesseract.js-data/eng"), "4.0.0_best_int", "eng.traineddata.gz");

for (const [from, to] of files) {
  if (!existsSync(from)) throw new Error(`OCR asset missing: ${from}`);
  copyFileSync(from, to);
}
if (!existsSync(lang)) throw new Error(`OCR asset missing: ${lang}`);
writeFileSync(join(out, "lang", "eng.traineddata"), gunzipSync(readFileSync(lang)));
console.log(`OCR assets copied to ${out}`);
