export interface ExtractedVideoFrame {
  imageId: string;
  fileName: string;
  mimeType: 'image/jpeg';
  base64Data: string;
  previewUrl: string;
  timestampSeconds: number;
  width: number;
  height: number;
}

/**
 * Incrementally extracts bounded frames from an MP4 video using a streaming ObjectURL
 * and HTML5 video element so the full video buffer is never loaded into JS memory.
 */
export async function extractVideoFramesIncremental(
  file: File,
  options: {
    intervalSeconds?: number;
    maxFrames?: number;
    onProgress?: (progressPct: number, frameCount: number) => void;
  } = {}
): Promise<ExtractedVideoFrame[]> {
  const intervalSeconds = Math.max(1, options.intervalSeconds ?? 3);
  const maxFrames = Math.min(4, Math.max(1, options.maxFrames ?? 3));

  const objectUrl = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'metadata';

  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () =>
        reject(new Error('Could not read video metadata. Ensure the file is a valid MP4.'));
      video.src = objectUrl;
    });

    const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 1;
    const captureTimestamps: number[] = [];

    for (let t = 0.5; t < duration && captureTimestamps.length < maxFrames; t += intervalSeconds) {
      captureTimestamps.push(Number(t.toFixed(2)));
    }
    if (captureTimestamps.length === 0) {
      captureTimestamps.push(0);
    }

    const canvas = document.createElement('canvas');
    const maxDim = 1280;
    const scale = Math.min(
      1,
      maxDim / Math.max(video.videoWidth || 1280, video.videoHeight || 720)
    );
    const width = Math.max(1, Math.round((video.videoWidth || 1280) * scale));
    const height = Math.max(1, Math.round((video.videoHeight || 720) * scale));
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable for frame extraction.');
    }

    const frames: ExtractedVideoFrame[] = [];

    for (let i = 0; i < captureTimestamps.length; i++) {
      const ts = captureTimestamps[i];
      await new Promise<void>((resolve, reject) => {
        const onSeeked = () => {
          video.removeEventListener('seeked', onSeeked);
          resolve();
        };
        const onErr = () => {
          video.removeEventListener('error', onErr);
          reject(new Error(`Failed seeking video at ${ts}s.`));
        };
        video.addEventListener('seeked', onSeeked, { once: true });
        video.addEventListener('error', onErr, { once: true });
        video.currentTime = Math.min(ts, Math.max(0, duration - 0.1));
      });

      ctx.drawImage(video, 0, 0, width, height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.84);
      const base64Data = dataUrl.split(',')[1] ?? '';

      frames.push({
        imageId: `frame-${i + 1}-${Date.now()}`,
        fileName: `${file.name.replace(/\.[^.]+$/, '')}_frame_${i + 1}.jpg`,
        mimeType: 'image/jpeg',
        base64Data,
        previewUrl: dataUrl,
        timestampSeconds: ts,
        width,
        height,
      });

      options.onProgress?.(
        Math.round(((i + 1) / captureTimestamps.length) * 100),
        frames.length
      );
    }

    return frames;
  } finally {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(objectUrl);
  }
}
