const ALLOWED_TYPES = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
const MAX_RAW_BYTES = 10 * 1024 * 1024; // 10 MB user upload limit
const MAX_DATA_URL_LENGTH = 900_000; // Keep comfortably under Firestore 1 MiB document cap

export interface PreparedImage {
  dataUrl: string;
  mimeType: string;
  fileName: string;
  sizeBytes: number;
}

export function isSafeImageDataUrl(value?: string | null): boolean {
  if (!value) return false;
  return /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(value);
}

/**
 * Validates PNG/JPG/JPEG/WEBP up to 10 MB and optimizes resolution/quality
 * so QR codes and payment screenshots remain sharp while fitting securely
 * inside persistent Firestore documents.
 */
export async function prepareUploadedImage(
  file: File,
  options: { maxDim?: number; preserveCrispQr?: boolean } = {},
): Promise<PreparedImage> {
  if (!ALLOWED_TYPES.includes(file.type.toLowerCase())) {
    throw new Error('Only PNG, JPG, JPEG, or WEBP image files are allowed.');
  }
  if (file.size > MAX_RAW_BYTES) {
    throw new Error('File size must be 10 MB or less.');
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  if (rawDataUrl.length <= 420_000 && !options.maxDim) {
    return {
      dataUrl: rawDataUrl,
      mimeType: file.type,
      fileName: sanitizeFileName(file.name),
      sizeBytes: file.size,
    };
  }

  const img = await loadImage(rawDataUrl);
  const maxDim = options.maxDim ?? (options.preserveCrispQr ? 900 : 1280);
  const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
  const targetW = Math.max(1, Math.round(img.width * scale));
  const targetH = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Unable to process image in this browser.');
  }
  ctx.fillStyle = '#FFFFFF';
  if (options.preserveCrispQr) {
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.imageSmoothingEnabled = false;
  }
  ctx.drawImage(img, 0, 0, targetW, targetH);

  const outputMime = options.preserveCrispQr ? 'image/png' : 'image/webp';
  let dataUrl = canvas.toDataURL(outputMime, options.preserveCrispQr ? undefined : 0.82);

  if (dataUrl.length > MAX_DATA_URL_LENGTH) {
    dataUrl = canvas.toDataURL('image/jpeg', 0.72);
  }
  if (dataUrl.length > MAX_DATA_URL_LENGTH) {
    const smaller = document.createElement('canvas');
    smaller.width = Math.round(targetW * 0.7);
    smaller.height = Math.round(targetH * 0.7);
    const sCtx = smaller.getContext('2d');
    if (sCtx) {
      sCtx.drawImage(canvas, 0, 0, smaller.width, smaller.height);
      dataUrl = smaller.toDataURL('image/jpeg', 0.65);
    }
  }
  if (dataUrl.length > MAX_DATA_URL_LENGTH) {
    throw new Error('Image is still too large after compression. Please upload a smaller screenshot.');
  }

  const finalMime = dataUrl.startsWith('data:image/png')
    ? 'image/png'
    : dataUrl.startsWith('data:image/webp')
      ? 'image/webp'
      : 'image/jpeg';

  return {
    dataUrl,
    mimeType: finalMime,
    fileName: sanitizeFileName(file.name),
    sizeBytes: Math.round((dataUrl.length * 3) / 4),
  };
}

export function normalizeUtr(utr: string): string {
  return utr.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
}

export function downloadDataUrl(dataUrl: string, fileName: string) {
  if (!isSafeImageDataUrl(dataUrl)) return;
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = sanitizeFileName(fileName || 'gh-leagues-image.png');
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80) || 'upload.png';
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode uploaded image.'));
    img.src = src;
  });
}
