export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export const ALLOWED_VIDEO_MIME_TYPES = ['video/mp4'] as const;

export const MAX_IMAGE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_VIDEO_SIZE_BYTES = 60 * 1024 * 1024; // 60 MB

export function sanitizeFileName(name: string): string {
  const cleaned = name
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/\.{2,}/g, '.')
    .slice(0, 120);
  return cleaned || 'uploaded_media';
}

export function validateMediaFile(file: File): {
  valid: boolean;
  kind: 'image' | 'video' | null;
  error?: string;
} {
  if (
    ALLOWED_IMAGE_MIME_TYPES.includes(
      file.type as (typeof ALLOWED_IMAGE_MIME_TYPES)[number]
    )
  ) {
    if (file.size > MAX_IMAGE_SIZE_BYTES) {
      return {
        valid: false,
        kind: null,
        error: `Image "${file.name}" exceeds the 10 MB limit (${(file.size / (1024 * 1024)).toFixed(1)} MB).`,
      };
    }
    return { valid: true, kind: 'image' };
  }

  if (
    ALLOWED_VIDEO_MIME_TYPES.includes(
      file.type as (typeof ALLOWED_VIDEO_MIME_TYPES)[number]
    )
  ) {
    if (file.size > MAX_VIDEO_SIZE_BYTES) {
      return {
        valid: false,
        kind: null,
        error: `Video "${file.name}" exceeds the 60 MB limit (${(file.size / (1024 * 1024)).toFixed(1)} MB).`,
      };
    }
    return { valid: true, kind: 'video' };
  }

  return {
    valid: false,
    kind: null,
    error: `Unsupported file type "${file.type || file.name}". Supported formats: JPEG, PNG, WebP images and MP4 video.`,
  };
}

/**
 * Resizes and compresses an uploaded image file in-browser to keep payloads lightweight
 * while preserving visual fidelity for multimodal disaster analysis.
 */
export async function prepareImageForAnalysis(
  file: File,
  maxDimension = 1024
): Promise<{
  base64Data: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  previewUrl: string;
  width: number;
  height: number;
}> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`Unable to decode image "${file.name}".`));
      el.src = objectUrl;
    });

    const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context is unavailable in this browser.');
    }
    ctx.drawImage(img, 0, 0, width, height);

    const outputMime =
      file.type === 'image/png'
        ? 'image/png'
        : file.type === 'image/webp'
          ? 'image/webp'
          : 'image/jpeg';
    const dataUrl = canvas.toDataURL(outputMime, 0.8);
    const base64Data = dataUrl.split(',')[1] ?? '';

    return {
      base64Data,
      mimeType: outputMime,
      previewUrl: dataUrl,
      width,
      height,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function urlToBase64Image(
  imageUrl: string,
  maxDimension = 1024
): Promise<{
  base64Data: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  width: number;
  height: number;
}> {
  const response = await fetch(imageUrl);
  if (!response.ok) {
    throw new Error(`Failed to fetch image from ${imageUrl}`);
  }
  const blob = await response.blob();
  const file = new File([blob], 'sample.jpg', {
    type: blob.type || 'image/jpeg',
  });
  const prepared = await prepareImageForAnalysis(file, maxDimension);
  return {
    base64Data: prepared.base64Data,
    mimeType: prepared.mimeType,
    width: prepared.width,
    height: prepared.height,
  };
}
