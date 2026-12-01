// In-browser OCR with Tesseract.js. The engine and English language data
// are served from /tesseract (copied at build time), loaded on first use.

let workerPromise = null;
let progressListener = null;

function assetBase() {
  return new URL("tesseract/", new URL(import.meta.env.BASE_URL || "/", window.location.origin)).href;
}

async function getWorker() {
  if (!workerPromise) {
    workerPromise = (async () => {
      const { createWorker } = await import("tesseract.js");
      const base = assetBase();
      const worker = await createWorker("eng", 1, {
        workerPath: `${base}worker.min.js`,
        corePath: base,
        langPath: `${base}lang`,
        gzip: false,
        workerBlobURL: false,
        logger: (message) => progressListener?.(message),
      });
      await worker.setParameters({ preserve_interword_spaces: "1" });
      return worker;
    })().catch((error) => {
      workerPromise = null;
      throw error;
    });
  }
  return workerPromise;
}

// Scales the photo to a size Tesseract handles well and boosts contrast.
async function prepareImage(file) {
  const bitmap = await createImageBitmap(file);
  const longest = Math.max(bitmap.width, bitmap.height);
  const scale = longest > 2400 ? 2400 / longest : longest < 1200 ? 1200 / longest : 1;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();

  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = image.data;
  let min = 255;
  let max = 0;
  for (let i = 0; i < data.length; i += 4) {
    const gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    data[i] = gray;
    if (gray < min) min = gray;
    if (gray > max) max = gray;
  }
  const range = Math.max(max - min, 1);
  const width = canvas.width;
  const height = canvas.height;
  const gray = new Uint8ClampedArray(width * height);
  for (let i = 0, p = 0; i < data.length; i += 4, p++) gray[p] = ((data[i] - min) / range) * 255;

  removeTableLines(gray, width, height);

  for (let i = 0, p = 0; i < data.length; i += 4, p++) data[i] = data[i + 1] = data[i + 2] = gray[p];
  ctx.putImageData(image, 0, 0);
  return canvas;
}

// Otsu threshold: the grey level that best separates ink from paper.
function otsu(gray) {
  const hist = new Array(256).fill(0);
  for (const v of gray) hist[v]++;
  const total = gray.length;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0;
  let wB = 0;
  let best = 0;
  let threshold = 128;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += t * hist[t];
    const between = wB * wF * (sumB / wB - (sum - sumB) / wF) ** 2;
    if (between > best) {
      best = between;
      threshold = t;
    }
  }
  return threshold;
}

// Table borders confuse OCR (read as | [ ] or merged into words). Erase long
// straight runs of dark pixels: far longer than any letter stroke.
function removeTableLines(gray, width, height) {
  const threshold = otsu(gray);
  const dark = (p) => gray[p] < threshold;
  const minH = Math.max(60, Math.round(width / 12));
  const minV = Math.max(40, Math.round(width / 25));
  const erase = new Uint8Array(width * height);

  for (let y = 0; y < height; y++) {
    let start = -1;
    for (let x = 0; x <= width; x++) {
      const isDark = x < width && dark(y * width + x);
      if (isDark && start < 0) start = x;
      if (!isDark && start >= 0) {
        if (x - start >= minH) {
          for (let dy = -1; dy <= 1; dy++) {
            const yy = y + dy;
            if (yy < 0 || yy >= height) continue;
            for (let xx = start; xx < x; xx++) erase[yy * width + xx] = 1;
          }
        }
        start = -1;
      }
    }
  }
  for (let x = 0; x < width; x++) {
    let start = -1;
    for (let y = 0; y <= height; y++) {
      const isDark = y < height && dark(y * width + x);
      if (isDark && start < 0) start = y;
      if (!isDark && start >= 0) {
        if (y - start >= minV) {
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx;
            if (xx < 0 || xx >= width) continue;
            for (let yy = start; yy < y; yy++) erase[yy * width + xx] = 1;
          }
        }
        start = -1;
      }
    }
  }
  for (let p = 0; p < erase.length; p++) if (erase[p]) gray[p] = 255;
}

const STATUS_TEXT = {
  "loading tesseract core": "Loading OCR engine…",
  "initializing tesseract": "Starting OCR engine…",
  "loading language traineddata": "Loading language data…",
  "initializing api": "Preparing…",
  "recognizing text": "Reading text…",
};

// Returns the recognised text. onProgress({ label, progress 0..1 }).
export async function recognizeImage(file, onProgress = () => {}) {
  if (!file || !file.type?.startsWith("image/")) {
    throw new Error("Please choose a photo or scanned image (JPG or PNG).");
  }
  progressListener = (m) => onProgress({ label: STATUS_TEXT[m.status] ?? "Working…", progress: m.progress ?? 0 });
  onProgress({ label: "Preparing image…", progress: 0 });
  try {
    const [worker, canvas] = await Promise.all([getWorker(), prepareImage(file)]);
    const { data } = await worker.recognize(canvas);
    return data.text ?? "";
  } catch (error) {
    throw new Error(error?.message?.includes("fetch") ? "Could not load the OCR engine. Check your connection and try again." : error?.message || "OCR failed.");
  } finally {
    progressListener = null;
  }
}
