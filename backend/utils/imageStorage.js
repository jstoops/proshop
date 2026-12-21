import fs from 'fs';
import path from 'path';
import { randomBytes } from 'crypto';
import Image from '../models/imageModel.js';

// Where uploaded product images are kept, from the IMAGE_STORAGE setting:
//
// - mongodb (the default): in the shop's database, in the images collection.
//   Needs no disk, so it works on a Render service without one.
// - disk: in the folder UPLOADS_DIR, such as a Render disk's /var/data/uploads.
//
// Both serve an image at the same address, /uploads/<name>, so products and
// orders don't change with the setting. Images aren't moved when it changes.
// Another place, such as an outside service, is added as a third kind with the
// same two functions: save and read.

export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

const CONTENT_TYPES = {
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
};

const NAME = /^[a-z0-9-]+\.(png|jpg|webp)$/;

/**
 * What kind of image the bytes are, from how the file starts, not from what
 * the browser said it was: the shop serves it back with that content type.
 *
 * @param {Buffer} data
 * @returns {'png' | 'jpg' | 'webp' | null}
 */
export function imageType(data) {
  const starts = (bytes, at = 0) =>
    data.length >= at + bytes.length &&
    data.subarray(at, at + bytes.length).equals(Buffer.from(bytes));

  if (starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'png';
  if (starts([0xff, 0xd8, 0xff])) return 'jpg';
  if (starts([...'RIFF'].map((c) => c.charCodeAt(0))) &&
      starts([...'WEBP'].map((c) => c.charCodeAt(0)), 8)) {
    return 'webp';
  }
  return null;
}

/** A new, unguessable name for an image of that type. */
export function newImageName(type) {
  return `image-${Date.now()}-${randomBytes(6).toString('hex')}.${type}`;
}

/**
 * The content type for an image's name, or null if no image can have that
 * name. Names come from the address, so this also keeps them inside the
 * folder.
 */
export function contentTypeOf(name) {
  const [, type] = NAME.exec(name) ?? [];
  return type ? CONTENT_TYPES[type] : null;
}

const mongodbStorage = {
  kind: 'mongodb',

  async save({ name, data, user }) {
    await Image.create({ name, contentType: contentTypeOf(name), data, user });
  },

  async read(name) {
    const image = await Image.findOne({ name }).select('contentType data');
    return image && { contentType: image.contentType, data: image.data };
  },
};

function diskStorage(folder) {
  return {
    kind: 'disk',
    folder,

    async save({ name, data }) {
      // Never replaces another image
      await fs.promises.writeFile(path.join(folder, name), data, { flag: 'wx' });
    },

    async read(name) {
      try {
        const data = await fs.promises.readFile(path.join(folder, name));
        return { contentType: contentTypeOf(name), data };
      } catch (err) {
        if (err.code === 'ENOENT' || err.code === 'EISDIR') return null;
        throw err;
      }
    },
  };
}

/**
 * Where to keep uploaded images, from IMAGE_STORAGE and UPLOADS_DIR.
 *
 * @throws {Error} If the setting is unknown, or `disk` has no folder the app
 *   can write to, so that the server doesn't start. Otherwise images would be
 *   lost without anyone noticing, as they would be on a Render service whose
 *   disk isn't there.
 */
export default function imageStorage(env = process.env) {
  const kind = (env.IMAGE_STORAGE ?? '').trim() || 'mongodb';

  if (kind === 'mongodb') {
    return mongodbStorage;
  }

  if (kind === 'disk') {
    const folder = (env.UPLOADS_DIR ?? '').trim();
    if (!folder) {
      throw new Error(
        'Set UPLOADS_DIR to the folder for uploaded images when IMAGE_STORAGE is disk (see .env.example)'
      );
    }
    const absolute = path.resolve(folder);
    try {
      if (!fs.statSync(absolute).isDirectory()) {
        throw new Error('not a folder');
      }
      fs.accessSync(absolute, fs.constants.W_OK);
    } catch {
      throw new Error(
        `UPLOADS_DIR must be a folder the app can write to: ${absolute}`
      );
    }
    return diskStorage(absolute);
  }

  throw new Error(`IMAGE_STORAGE must be mongodb or disk, not "${kind}"`);
}
