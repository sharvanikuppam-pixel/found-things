import { describe, expect, it, vi } from 'vitest';
import type { Storage } from 'firebase-admin/storage';
import { FirebaseImageStorageService } from './storageService';

describe('FirebaseImageStorageService', () => {
  const sampleImage = {
    buffer: Buffer.from('fake-webp-bytes'),
    mimeType: 'image/webp' as const,
    extension: 'webp' as const,
  };

  it('reports unconfigured when storage or bucket name is missing and returns null on upload', async () => {
    const noStorage = new FirebaseImageStorageService(null, 'bucket-name');
    expect(noStorage.isConfigured()).toBe(false);
    expect(await noStorage.uploadItemImage('lost', 'item-1', sampleImage)).toBeNull();
    await expect(noStorage.deleteItemImage('items/lost/1/a.webp')).resolves.toBeUndefined();

    const noBucket = new FirebaseImageStorageService({} as Storage, '');
    expect(noBucket.isConfigured()).toBe(false);
    expect(await noBucket.uploadItemImage('found', 'item-2', sampleImage)).toBeNull();
  });

  it('uploads image with cacheControl and download token, builds URL, and deletes with ignoreNotFound', async () => {
    const saveMock = vi.fn().mockResolvedValue(undefined);
    const deleteMock = vi.fn().mockResolvedValue(undefined);
    const fileMock = vi.fn().mockReturnValue({
      save: saveMock,
      delete: deleteMock,
    });
    const bucketMock = vi.fn().mockReturnValue({ file: fileMock });
    const fakeStorage = { bucket: bucketMock } as unknown as Storage;

    const service = new FirebaseImageStorageService(
      fakeStorage,
      'lost-found-prod.firebasestorage.app'
    );
    expect(service.isConfigured()).toBe(true);

    const result = await service.uploadItemImage('found', 'item-99', sampleImage);
    expect(result).not.toBeNull();
    expect(result!.storagePath).toMatch(/^items\/found\/item-99\/[a-f0-9-]+\.webp$/);
    expect(result!.imageUrl).toContain(
      'https://firebasestorage.googleapis.com/v0/b/lost-found-prod.firebasestorage.app/o/'
    );
    expect(result!.imageUrl).toContain(encodeURIComponent(result!.storagePath));
    expect(result!.imageUrl).toContain('alt=media&token=');

    expect(bucketMock).toHaveBeenCalledWith('lost-found-prod.firebasestorage.app');
    expect(saveMock).toHaveBeenCalledWith(
      sampleImage.buffer,
      expect.objectContaining({
        resumable: false,
        contentType: 'image/webp',
        metadata: expect.objectContaining({
          cacheControl: 'public, max-age=31536000',
        }),
      })
    );

    await service.deleteItemImage('');
    expect(deleteMock).not.toHaveBeenCalled();

    await service.deleteItemImage(result!.storagePath);
    expect(deleteMock).toHaveBeenCalledWith({ ignoreNotFound: true });
  });

  it('propagates storage SDK upload errors cleanly', async () => {
    const saveMock = vi.fn().mockRejectedValue(new Error('Bucket quota exceeded'));
    const fakeStorage = {
      bucket: () => ({ file: () => ({ save: saveMock }) }),
    } as unknown as Storage;

    const service = new FirebaseImageStorageService(fakeStorage, 'test-bucket');
    await expect(
      service.uploadItemImage('lost', 'item-fail', sampleImage)
    ).rejects.toThrow('Bucket quota exceeded');
  });
});
