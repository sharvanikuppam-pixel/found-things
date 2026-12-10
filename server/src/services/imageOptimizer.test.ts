import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { optimizeItemImage } from './imageOptimizer';

describe('Server-Side Image Optimization', () => {
  it('resizes oversized images to <=1280px and compresses to WebP', async () => {
    const largePng = await sharp({
      create: {
        width: 2400,
        height: 1800,
        channels: 3,
        background: { r: 24, g: 64, b: 140 },
      },
    })
      .png()
      .toBuffer();

    const optimized = await optimizeItemImage({
      buffer: largePng,
      mimeType: 'image/png',
      extension: 'png',
    });

    const meta = await sharp(optimized.buffer).metadata();
    expect(optimized.mimeType).toBe('image/webp');
    expect(optimized.extension).toBe('webp');
    expect(meta.width).toBeLessThanOrEqual(1280);
    expect(meta.height).toBeLessThanOrEqual(1280);
    expect(optimized.buffer.length).toBeLessThan(largePng.length);
  });

  it('preserves tiny synthetic buffers safely without throwing', async () => {
    const tiny = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const result = await optimizeItemImage({
      buffer: tiny,
      mimeType: 'image/png',
      extension: 'png',
    });
    expect(result.buffer).toEqual(tiny);
    expect(result.extension).toBe('png');
  });
});
