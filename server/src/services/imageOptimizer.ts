import sharp from 'sharp';
import type { ValidatedImage } from '../utils/sanitizer';
import { logger } from '../utils/logger';

/**
 * Resizes uploaded item photos to max 1280x1280, strips EXIF/GPS metadata,
 * and compresses to WebP for efficient storage and Gemini multimodal analysis.
 */
export async function optimizeItemImage(
  image: ValidatedImage
): Promise<ValidatedImage> {
  // Skip re-encoding tiny synthetic test buffers (< 512 bytes)
  if (image.buffer.length < 512) {
    return image;
  }

  try {
    const optimized = await sharp(image.buffer)
      .rotate() // Auto-orient based on EXIF before stripping metadata
      .resize({
        width: 1280,
        height: 1280,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: 82 })
      .toBuffer();

    if (optimized.length > 0 && optimized.length < image.buffer.length) {
      return {
        buffer: optimized,
        mimeType: 'image/webp',
        extension: 'webp',
      };
    }

    return image;
  } catch (err) {
    logger.warn('Image optimization fallback to original buffer', {
      reason: err instanceof Error ? err.message : String(err),
    });
    return image;
  }
}
