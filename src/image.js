// Turns any phone photo into an Amazon-ready image:
// 2000x2000 px, pure white background (RGB 255,255,255), product filling ~85% of the frame.
const SIZE = 2000;
const FILL = 0.85;

/**
 * @param {Blob} file
 * @param {{removeBg?: boolean, onProgress?: (label: string, fraction: number) => void}} opts
 * @returns {Promise<Blob>} JPEG blob
 */
export async function processPhoto(file, { removeBg = true, onProgress } = {}) {
  let source = file;

  if (removeBg) {
    // Loaded lazily: the AI model (~40 MB) downloads once, then is cached by the browser.
    const { removeBackground } = await import('@imgly/background-removal');
    source = await removeBackground(file, {
      output: { format: 'image/png' },
      progress: (key, current, total) => {
        const label = key.startsWith('fetch') ? 'downloading AI model (first time only)' : 'removing background';
        onProgress?.(label, total ? current / total : 0);
      },
    });
  }

  onProgress?.('placing on white background', 1);
  const bmp = await createImageBitmap(source);
  const box = removeBg ? contentBox(bmp) : { x: 0, y: 0, w: bmp.width, h: bmp.height };

  const scale = (SIZE * FILL) / Math.max(box.w, box.h);
  const w = Math.round(box.w * scale);
  const h = Math.round(box.h * scale);

  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, box.x, box.y, box.w, box.h, Math.round((SIZE - w) / 2), Math.round((SIZE - h) / 2), w, h);
  bmp.close?.();

  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
}

/** Bounding box of the non-transparent pixels (the product after background removal). */
function contentBox(bmp) {
  const s = Math.min(1, 512 / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * s));
  const h = Math.max(1, Math.round(bmp.height * s));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bmp, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);

  let minX = w, minY = h, maxX = -1, maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] > 20) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return { x: 0, y: 0, w: bmp.width, h: bmp.height };

  minX = Math.max(0, minX - 2);
  minY = Math.max(0, minY - 2);
  maxX = Math.min(w - 1, maxX + 2);
  maxY = Math.min(h - 1, maxY + 2);

  const x = minX / s;
  const y = minY / s;
  return {
    x,
    y,
    w: Math.min(bmp.width - x, (maxX - minX + 1) / s),
    h: Math.min(bmp.height - y, (maxY - minY + 1) / s),
  };
}

/** Small JPEG as base64 (no data: prefix) for sending to the AI. */
export async function toJpegBase64(blob, max = 768) {
  const bmp = await createImageBitmap(blob);
  const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * s);
  c.height = Math.round(bmp.height * s);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  return c.toDataURL('image/jpeg', 0.85).split(',')[1];
}
