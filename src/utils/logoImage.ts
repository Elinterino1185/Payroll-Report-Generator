const ALLOWED_LOGO_TYPES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp']);
const MAX_LOGO_FILE_BYTES = 5 * 1024 * 1024; // 5 MB raw upload limit
const MAX_LOGO_DIMENSION = 256;
const SAFE_DATA_URL_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;

/**
 * Strictly validates that a logo URL is a safe raster data URL (PNG/JPEG/WebP).
 * Rejects SVG, javascript:, http:, and malformed URLs.
 */
export function isSafeRasterLogoDataUrl(value: string | undefined | null): value is string {
  if (!value || typeof value !== 'string') return false;
  return value.length <= 450_000 && SAFE_DATA_URL_RE.test(value);
}

/**
 * Validates, resizes (max 256x256 preserving aspect ratio), and encodes an uploaded
 * school logo as a compact raster data URL suitable for localStorage and print headers.
 */
export async function processSchoolLogoFile(file: File): Promise<string> {
  const mime = (file.type || '').toLowerCase();
  if (!ALLOWED_LOGO_TYPES.has(mime)) {
    throw new Error('Please upload a PNG, JPG, or WebP image for the school logo.');
  }
  if (file.size === 0) {
    throw new Error('The selected image file is empty.');
  }
  if (file.size > MAX_LOGO_FILE_BYTES) {
    throw new Error('School logo must be smaller than 5 MB.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode that image file.'));
      el.src = objectUrl;
    });

    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (!srcW || !srcH) {
      throw new Error('Invalid image dimensions.');
    }

    const scale = Math.min(1, MAX_LOGO_DIMENSION / srcW, MAX_LOGO_DIMENSION / srcH);
    const targetW = Math.max(1, Math.round(srcW * scale));
    const targetH = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Unable to process logo image in this browser.');
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.clearRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    // Prefer PNG to keep transparent school seals crisp; fall back to JPEG if too large (ExcelJS supports PNG/JPEG)
    let dataUrl = canvas.toDataURL('image/png');
    if (dataUrl.length > 260_000) {
      const jpgCanvas = document.createElement('canvas');
      jpgCanvas.width = targetW;
      jpgCanvas.height = targetH;
      const jpgCtx = jpgCanvas.getContext('2d');
      if (jpgCtx) {
        jpgCtx.fillStyle = '#ffffff';
        jpgCtx.fillRect(0, 0, targetW, targetH);
        jpgCtx.drawImage(canvas, 0, 0);
        dataUrl = jpgCanvas.toDataURL('image/jpeg', 0.88);
      }
    }
    if (!isSafeRasterLogoDataUrl(dataUrl)) {
      throw new Error('Processed logo image could not be encoded safely.');
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Resizes and center-crops an uploaded employee portrait to a compact 220x220 JPEG
 * so worksheets stay visually identifiable without bloating SQLite or localStorage.
 */
export async function processEmployeePhotoFile(file: File): Promise<string> {
  const mime = (file.type || '').toLowerCase();
  if (!ALLOWED_LOGO_TYPES.has(mime)) {
    throw new Error('Please upload a PNG, JPG, or WebP photo.');
  }
  if (file.size === 0) {
    throw new Error('The selected photo file is empty.');
  }
  if (file.size > MAX_LOGO_FILE_BYTES) {
    throw new Error('Employee photo must be smaller than 5 MB.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode that image file.'));
      el.src = objectUrl;
    });

    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (!srcW || !srcH) {
      throw new Error('Invalid image dimensions.');
    }

    const side = Math.min(srcW, srcH);
    const sx = Math.floor((srcW - side) / 2);
    const sy = Math.floor((srcH - side) / 2);
    const targetSize = 220;

    const canvas = document.createElement('canvas');
    canvas.width = targetSize;
    canvas.height = targetSize;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Unable to process employee photo in this browser.');
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetSize, targetSize);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, sx, sy, side, side, 0, 0, targetSize, targetSize);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    if (!isSafeRasterLogoDataUrl(dataUrl)) {
      throw new Error('Processed photo could not be encoded safely.');
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
