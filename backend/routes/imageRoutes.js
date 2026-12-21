import express from 'express';
import asyncHandler from '../middleware/asyncHandler.js';
import { notFound } from '../middleware/errorMiddleware.js';
import { contentTypeOf } from '../utils/imageStorage.js';

// An image's name is new for each upload and its bytes never change, so
// browsers may keep it for a year without asking again
const CACHE_FOR_A_YEAR = 'public, max-age=31536000, immutable';

/**
 * GET /uploads/<name>: an uploaded image, from `storage` (see
 * utils/imageStorage.js). Anything else under /uploads answers 404, never the
 * shop's page.
 */
export default function imageRoutes(storage) {
  const router = express.Router();

  router.get(
    '/:name',
    asyncHandler(async (req, res, next) => {
      const { name } = req.params;
      const image = contentTypeOf(name) && (await storage.read(name));
      if (!image) {
        return next();
      }

      res.set('Cache-Control', CACHE_FOR_A_YEAR);
      res.type(image.contentType).send(image.data);
    })
  );

  router.use(notFound);

  return router;
}
