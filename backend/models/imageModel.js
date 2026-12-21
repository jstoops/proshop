import mongoose from 'mongoose';

// An uploaded product image, when IMAGE_STORAGE is mongodb (see
// utils/imageStorage.js). Kept apart from the products, so that product lists
// don't carry the images' bytes
const imageSchema = mongoose.Schema(
  {
    // The last part of its address, /uploads/<name>
    name: { type: String, required: true, unique: true },
    contentType: { type: String, required: true },
    data: { type: Buffer, required: true },
    // Who uploaded it, so that the real-database tests can remove their own
    user: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      ref: 'User',
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

const Image = mongoose.model('Image', imageSchema);

export default Image;
