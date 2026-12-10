import crypto from 'node:crypto';
import type { Storage } from 'firebase-admin/storage';
import type { ValidatedImage } from '../utils/sanitizer';

export interface UploadedImageResult {
  imageUrl: string;
  storagePath: string;
}

export interface ImageStorageService {
  isConfigured(): boolean;
  uploadItemImage(
    itemType: 'lost' | 'found',
    itemId: string,
    image: ValidatedImage
  ): Promise<UploadedImageResult | null>;
  deleteItemImage(storagePath: string): Promise<void>;
}

export class FirebaseImageStorageService implements ImageStorageService {
  constructor(
    private readonly storage: Storage | null,
    private readonly bucketName: string
  ) {}

  isConfigured(): boolean {
    return Boolean(this.storage && this.bucketName);
  }

  async uploadItemImage(
    itemType: 'lost' | 'found',
    itemId: string,
    image: ValidatedImage
  ): Promise<UploadedImageResult | null> {
    if (!this.storage || !this.bucketName) {
      return null;
    }

    const bucket = this.storage.bucket(this.bucketName);
    const token = crypto.randomUUID();
    const fileName = `${crypto.randomUUID()}.${image.extension}`;
    const storagePath = `items/${itemType}/${itemId}/${fileName}`;
    const file = bucket.file(storagePath);

    await file.save(image.buffer, {
      resumable: false,
      contentType: image.mimeType,
      metadata: {
        contentType: image.mimeType,
        cacheControl: 'public, max-age=31536000',
        metadata: {
          firebaseStorageDownloadTokens: token,
        },
      },
    });

    const encodedPath = encodeURIComponent(storagePath);
    const imageUrl = `https://firebasestorage.googleapis.com/v0/b/${this.bucketName}/o/${encodedPath}?alt=media&token=${token}`;

    return {
      imageUrl,
      storagePath,
    };
  }

  async deleteItemImage(storagePath: string): Promise<void> {
    if (!this.storage || !this.bucketName || !storagePath) {
      return;
    }
    const file = this.storage.bucket(this.bucketName).file(storagePath);
    await file.delete({ ignoreNotFound: true });
  }
}
