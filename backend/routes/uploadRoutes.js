import path from 'path';
import express from 'express';
import multer from 'multer';
import { protect, admin } from '../middleware/authMiddleware.js';
import {
  MAX_IMAGE_BYTES,
  imageType,
  newImageName,
} from '../utils/imageStorage.js';

const INCOMPLETE = 'The upload was incomplete. Please try again';
const TOO_LARGE = `Images can be at most ${MAX_IMAGE_BYTES / 1024 / 1024} MB`;

function fileFilter(req, file, cb) {
  const filetypes = /jpe?g|png|webp/;
  const mimetypes = /image\/jpe?g|image\/png|image\/webp/;

  const extname = filetypes.test(path.extname(file.originalname).toLowerCase());
  const mimetype = mimetypes.test(file.mimetype);

  if (extname && mimetype) {
    cb(null, true);
  } else {
    cb(Object.assign(new Error('Images only!'), { status: 400 }), false);
  }
}

/**
 * POST /api/upload: an admin uploads a product image, which is kept by
 * `storage` (see utils/imageStorage.js) and served at the address returned.
 */
export default function uploadRoutes(storage) {
  const router = express.Router();

  // Held in memory until it has been checked, at most MAX_IMAGE_BYTES
  const upload = multer({
    storage: multer.memoryStorage(),
    fileFilter,
    limits: { fileSize: MAX_IMAGE_BYTES, files: 1 },
  });
  const uploadSingleImage = upload.single('image');

  router.post('/', protect, admin, (req, res, next) => {
    uploadSingleImage(req, res, async function (err) {
      if (err?.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).send({ message: TOO_LARGE });
      }
      // A problem with the upload itself (not an image, an unexpected field)
      // is the client's
      if (err instanceof multer.MulterError || err?.status === 400) {
        return res.status(400).send({ message: err.message });
      }
      // Anything else is from reading the request, such as one that was cut
      // off: the file is held in memory, so there's no disk to fail
      if (err) {
        return res.status(400).send({ message: INCOMPLETE });
      }

      if (!req.file) {
        return res.status(400).send({ message: 'No image file provided' });
      }

      // The browser's word for what the file is isn't enough: it is served
      // back as the kind of image its bytes are
      const type = imageType(req.file.buffer);
      if (!type) {
        return res.status(400).send({ message: 'Images only!' });
      }

      const name = newImageName(type);
      try {
        await storage.save({ name, data: req.file.buffer, user: req.user._id });
      } catch (saveError) {
        // Such as a full disk. Its message, which can name the file's path,
        // isn't for the browser
        return next(saveError);
      }

      res.status(200).send({
        message: 'Image uploaded successfully',
        image: `/uploads/${name}`,
      });
    });
  });

  return router;
}
