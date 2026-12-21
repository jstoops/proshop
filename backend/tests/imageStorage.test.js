import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import imageStorage, {
  contentTypeOf,
  imageType,
  newImageName,
} from '../utils/imageStorage.js';
import { images } from './helpers/images.js';

describe('imageStorage settings', () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'proshop-images-'));
  after(() => fs.rmSync(folder, { recursive: true, force: true }));

  it('keeps images in MongoDB unless told otherwise', () => {
    assert.equal(imageStorage({}).kind, 'mongodb');
    assert.equal(imageStorage({ IMAGE_STORAGE: '' }).kind, 'mongodb');
    assert.equal(imageStorage({ IMAGE_STORAGE: 'mongodb' }).kind, 'mongodb');
  });

  it('keeps them on disk in UPLOADS_DIR', () => {
    const storage = imageStorage({ IMAGE_STORAGE: 'disk', UPLOADS_DIR: folder });
    assert.equal(storage.kind, 'disk');
    assert.equal(storage.folder, folder);
  });

  it('refuses an unknown kind', () => {
    for (const value of ['Disk', 's3', 'memory']) {
      assert.throws(
        () => imageStorage({ IMAGE_STORAGE: value }),
        new RegExp(`IMAGE_STORAGE must be mongodb or disk, not "${value}"`)
      );
    }
  });

  it('refuses disk without a folder', () => {
    for (const UPLOADS_DIR of [undefined, '', '  ']) {
      assert.throws(
        () => imageStorage({ IMAGE_STORAGE: 'disk', UPLOADS_DIR }),
        /Set UPLOADS_DIR/
      );
    }
  });

  it('refuses a folder that is not there, or is a file', () => {
    const file = path.join(folder, 'a-file');
    fs.writeFileSync(file, '');
    for (const UPLOADS_DIR of [path.join(folder, 'missing'), file]) {
      assert.throws(
        () => imageStorage({ IMAGE_STORAGE: 'disk', UPLOADS_DIR }),
        /UPLOADS_DIR must be a folder the app can write to/
      );
    }
  });

  it('refuses a folder the app cannot write to', (t) => {
    // Tests often run as root, who can write anywhere
    t.mock.method(fs, 'accessSync', () => {
      throw Object.assign(new Error('EACCES'), { code: 'EACCES' });
    });
    assert.throws(
      () => imageStorage({ IMAGE_STORAGE: 'disk', UPLOADS_DIR: folder }),
      /UPLOADS_DIR must be a folder the app can write to/
    );
  });

  it('passes on a disk error other than a missing image', async (t) => {
    const storage = imageStorage({ IMAGE_STORAGE: 'disk', UPLOADS_DIR: folder });
    t.mock.method(fs.promises, 'readFile', () =>
      Promise.reject(Object.assign(new Error('EIO'), { code: 'EIO' }))
    );
    await assert.rejects(storage.read('image-1.png'), /EIO/);
  });
});

describe('image names and types', () => {
  it('tells the type from the bytes', () => {
    assert.equal(imageType(images.png), 'png');
    assert.equal(imageType(images.jpg), 'jpg');
    assert.equal(imageType(images.webp), 'webp');
    assert.equal(imageType(Buffer.from('hello')), null);
    assert.equal(imageType(Buffer.from('RIFF0000WAVE')), null);
    assert.equal(imageType(Buffer.alloc(0)), null);
  });

  it('makes a new name for each image', () => {
    const a = newImageName('png');
    const b = newImageName('png');
    assert.notEqual(a, b);
    assert.match(a, /^image-\d+-[0-9a-f]{12}\.png$/);
    assert.equal(contentTypeOf(a), 'image/png');
  });

  it('only accepts names an image can have', () => {
    assert.equal(contentTypeOf('image-1.jpg'), 'image/jpeg');
    assert.equal(contentTypeOf('image-1.webp'), 'image/webp');
    for (const name of ['../.env', 'image-1.html', 'image-1.png/', '.png', 'Image.PNG', 'image-1.png.html']) {
      assert.equal(contentTypeOf(name), null, name);
    }
  });
});
