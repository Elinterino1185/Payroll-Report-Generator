export const DEPED_SEAL_SRC = './assets/aistudio/image_91925005.png';

let cachedDepEdSealDataUrl: string | null = null;
let sealLoadPromise: Promise<string | null> | null = null;

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to read DepEd seal as data URL.'));
      }
    };
    reader.onerror = () => reject(reader.error || new Error('FileReader error'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Loads the official DepEd circular seal from /public/assets/aistudio/image_91925005.png
 * as a base64 data URL for embedding inside downloaded Excel (.xlsx) and PDF Transmittal reports.
 */
export async function loadDepEdSealDataUrl(): Promise<string | null> {
  if (cachedDepEdSealDataUrl) return cachedDepEdSealDataUrl;
  if (typeof window === 'undefined' || typeof fetch === 'undefined') return null;

  if (!sealLoadPromise) {
    sealLoadPromise = (async () => {
      try {
        const res = await fetch(DEPED_SEAL_SRC, { cache: 'force-cache' });
        if (!res.ok) return null;
        const blob = await res.blob();
        const rawDataUrl = await blobToDataUrl(blob);
        if (/^data:image\/(png|jpeg|jpg|webp);base64,/i.test(rawDataUrl)) {
          const normalized = rawDataUrl.replace(
            /^data:image\/jpg;base64,/i,
            'data:image/jpeg;base64,'
          );
          cachedDepEdSealDataUrl = normalized;
          return normalized;
        }
        return null;
      } catch {
        return null;
      } finally {
        sealLoadPromise = null;
      }
    })();
  }

  return sealLoadPromise;
}

if (typeof window !== 'undefined') {
  void loadDepEdSealDataUrl();
}
