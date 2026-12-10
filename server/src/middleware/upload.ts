import multer from 'multer';
import { ALLOWED_IMAGE_MIME_TYPES, MAX_IMAGE_SIZE_BYTES } from '@lost-found/shared';
import { ImageValidationError } from '../utils/sanitizer';

export const imageUploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_IMAGE_SIZE_BYTES,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    if (
      ALLOWED_IMAGE_MIME_TYPES.includes(
        file.mimetype as (typeof ALLOWED_IMAGE_MIME_TYPES)[number]
      )
    ) {
      cb(null, true);
    } else {
      cb(
        new ImageValidationError(
          'Unsupported image type. Please upload a JPEG, PNG, or WebP file.'
        )
      );
    }
  },
});
