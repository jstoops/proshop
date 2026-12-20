import path from 'path';
import express from 'express';
import multer from 'multer';
import { protect, admin } from '../middleware/authMiddleware.js';

const router = express.Router();

const storage = multer.diskStorage({
  destination(req, file, cb) {
    cb(null, 'uploads/');
  },
  filename(req, file, cb) {
    cb(
      null,
      `${file.fieldname}-${Date.now()}${path.extname(file.originalname)}`
    );
  },
});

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

const upload = multer({ storage, fileFilter });
const uploadSingleImage = upload.single('image');

router.post('/', protect, admin, (req, res, next) => {
  uploadSingleImage(req, res, function (err) {
    // A problem with the upload itself (not an image, an unexpected field)
    // is the client's; anything else, such as a full disk, is the server's,
    // and its message (which names the file's path) isn't for the browser
    if (err instanceof multer.MulterError || err?.status === 400) {
      return res.status(400).send({ message: err.message });
    }
    if (err) {
      return next(err);
    }

    if (!req.file) {
      return res.status(400).send({ message: 'No image file provided' });
    }

    res.status(200).send({
      message: 'Image uploaded successfully',
      // Not file.path, which has backslashes on Windows
      image: `/uploads/${req.file.filename}`,
    });
  });
});

export default router;
