/**
 * Browser-side image compression & hashing utility.
 *
 * NOTE: PDFs cannot be reliably compressed in the browser, so PDF files are
 * stored unmodified and their size is reported as-is.
 * --> SERVER-SIDE PDF OPTIMIZATION WILL BE ADDED WITH THE BACKEND
 *     (e.g., Ghostscript / qpdf linearization + malware scan in upload pipeline).
 */

export interface CompressedUploadResult {
  blob: Blob;
  thumbBlob?: Blob;
  thumbDataUrl?: string;
  mimeType: string;
  originalSizeBytes: number;
  storedSizeBytes: number;
  width?: number;
  height?: number;
  hash: string;
  wasCompressed: boolean;
}

export async function sha256Hex(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback deterministic hash for restricted non-secure contexts
  const bytes = new Uint8Array(buffer);
  let h = 2166136261;
  for (let i = 0; i < bytes.length; i += Math.max(1, Math.floor(bytes.length / 4096))) {
    h ^= bytes[i];
    h = Math.imul(h, 16777619);
  }
  return `fb-${(h >>> 0).toString(16)}-${blob.size}`;
}

async function loadImageOriented(file: Blob): Promise<{
  source: ImageBitmap | HTMLImageElement;
  width: number;
  height: number;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === 'function') {
    try {
      // imageOrientation: 'from-image' fixes EXIF rotation upright automatically
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return {
        source: bmp,
        width: bmp.width,
        height: bmp.height,
        cleanup: () => bmp.close(),
      };
    } catch {
      // fall through to HTMLImageElement
    }
  }
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({
        source: img,
        width: img.naturalWidth,
        height: img.naturalHeight,
        cleanup: () => URL.revokeObjectURL(url),
      });
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (b) resolve(b);
        else reject(new Error('Canvas encoding failed'));
      },
      mime,
      quality
    );
  });
}

export async function processFileForStorage(file: File | Blob): Promise<CompressedUploadResult> {
  const originalHash = await sha256Hex(file);
  const originalSizeBytes = file.size;
  const mime = file.type || 'application/octet-stream';

  // PDFs and non-raster images: store as uploaded
  if (!mime.startsWith('image/') || mime === 'image/svg+xml' || mime === 'image/gif') {
    return {
      blob: file,
      mimeType: mime,
      originalSizeBytes,
      storedSizeBytes: file.size,
      hash: originalHash,
      wasCompressed: false,
    };
  }

  const { source, width, height, cleanup } = await loadImageOriented(file);
  try {
    const maxLongSide = 2000;
    const scale = Math.min(1, maxLongSide / Math.max(width, height));
    const targetW = Math.max(1, Math.round(width * scale));
    const targetH = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not initialize 2D canvas context');
    ctx.drawImage(source as CanvasImageSource, 0, 0, targetW, targetH);

    // Prefer WebP if supported, fallback to JPEG
    let outputMime = 'image/webp';
    let compressedBlob = await canvasToBlob(canvas, outputMime, 0.8);
    if (compressedBlob.type !== 'image/webp') {
      outputMime = 'image/jpeg';
      compressedBlob = await canvasToBlob(canvas, outputMime, 0.8);
    }

    // 400px thumbnail for fast grid / chip previews
    const thumbScale = Math.min(1, 400 / Math.max(width, height));
    const thumbW = Math.max(1, Math.round(width * thumbScale));
    const thumbH = Math.max(1, Math.round(height * thumbScale));
    const thumbCanvas = document.createElement('canvas');
    thumbCanvas.width = thumbW;
    thumbCanvas.height = thumbH;
    const tCtx = thumbCanvas.getContext('2d');
    tCtx?.drawImage(source as CanvasImageSource, 0, 0, thumbW, thumbH);
    const thumbBlob = await canvasToBlob(thumbCanvas, 'image/jpeg', 0.72);
    const thumbDataUrl = thumbCanvas.toDataURL('image/jpeg', 0.7);

    // If re-encoding somehow got bigger on tiny images, still keep compressed if smaller
    const finalBlob = compressedBlob.size < file.size ? compressedBlob : file;
    const finalMime = finalBlob === compressedBlob ? outputMime : mime;

    return {
      blob: finalBlob,
      thumbBlob,
      thumbDataUrl,
      mimeType: finalMime,
      originalSizeBytes,
      storedSizeBytes: finalBlob.size,
      width: targetW,
      height: targetH,
      hash: originalHash,
      wasCompressed: finalBlob.size < originalSizeBytes,
    };
  } finally {
    cleanup();
  }
}
