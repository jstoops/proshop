// Uploading product images and serving them back, with IMAGE_STORAGE=disk, in
// production mode. The same with MongoDB is in upload.mongodb.test.js.
import { after, before, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { images, tooLarge } from './helpers/images.js';

const uploadsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'proshop-uploads-'));
const buildDir = path.resolve('frontend/build');
const indexPath = path.join(buildDir, 'index.html');
const buildExisted = fs.existsSync(buildDir);

process.env.NODE_ENV = 'production';
process.env.PROXY_HOPS = '0';
process.env.JWT_SECRET = 'upload-secret-of-at-least-32-bytes!';
process.env.PAYPAL_CLIENT_ID = 'paypal-client';
process.env.PAYPAL_APP_SECRET = 'paypal-secret';
process.env.PAYPAL_API_URL = 'https://paypal.test';
process.env.IMAGE_STORAGE = 'disk';
process.env.UPLOADS_DIR = uploadsDir;

// The shop's page, which must never stand in for an image
fs.mkdirSync(buildDir, { recursive: true });
// Only if there isn't one, in a single step: a real build's page is left alone
let indexExisted = false;
try {
  fs.writeFileSync(indexPath, '<html><body>proshop</body></html>', { flag: 'wx' });
} catch (err) {
  if (err.code !== 'EEXIST') throw err;
  indexExisted = true;
}

const { default: app } = await import('../app.js');
const { default: User } = await import('../models/userModel.js');

const ADMIN_ID = '507f1f77bcf86cd799439011';
const SHOPPER_ID = '507f1f77bcf86cd799439012';
const users = {
  [ADMIN_ID]: { _id: ADMIN_ID, name: 'Admin', isAdmin: true },
  [SHOPPER_ID]: { _id: SHOPPER_ID, name: 'Shopper', isAdmin: false },
};

const { csrfTokenFor } = await import('../utils/csrfToken.js');

// The session cookie, and its CSRF token, as the shop's pages would send them
function session(req, userId) {
  const token = jwt.sign({ userId }, process.env.JWT_SECRET);
  return req.set('Cookie', `jwt=${token}`).set('X-CSRF-Token', csrfTokenFor(token));
}

// Upload is admin-only; every request below signs in as the admin unless the
// test says otherwise.
function upload(userId = ADMIN_ID) {
  const req = request(app).post('/api/upload');
  return userId ? session(req, userId) : req;
}

after(() => {
  fs.rmSync(uploadsDir, { recursive: true, force: true });
  if (!buildExisted) {
    fs.rmSync(buildDir, { recursive: true, force: true });
  } else if (!indexExisted) {
    fs.rmSync(indexPath, { force: true });
  }
});

const stored = () => fs.readdirSync(uploadsDir).sort();

describe('POST /api/upload, kept on disk', () => {
  before(() => {
    // Stand in for the database: protect() looks the session user up by id
    mock.method(User, 'findById', (id) => ({
      select: () => Promise.resolve(users[id] ?? null),
    }));
  });

  after(() => mock.restoreAll());

  it('stores a png in UPLOADS_DIR and serves it back', async () => {
    const res = await upload().attach('image', images.png, 'pixel.png');

    assert.equal(res.status, 200);
    assert.equal(res.body.message, 'Image uploaded successfully');
    assert.match(res.body.image, /^\/uploads\/image-\d+-[0-9a-f]{12}\.png$/);
    const name = res.body.image.split('/').pop();
    assert.ok(stored().includes(name));

    const image = await request(app).get(res.body.image);
    assert.equal(image.status, 200);
    assert.equal(image.headers['content-type'], 'image/png');
    assert.match(image.headers['cache-control'], /max-age=31536000/);
    assert.equal(image.headers['x-content-type-options'], 'nosniff');
    assert.deepEqual(image.body, images.png);
  });

  it('accepts jpeg and webp images, served with their own type', async () => {
    for (const [type, contentType] of [
      ['jpg', 'image/jpeg'],
      ['webp', 'image/webp'],
    ]) {
      const res = await upload().attach('image', images[type], {
        filename: `pixel.${type}`,
        contentType,
      });
      assert.equal(res.status, 200);
      assert.match(res.body.image, new RegExp(`\\.${type}$`));

      const image = await request(app).get(res.body.image).buffer(true);
      assert.equal(image.headers['content-type'], contentType);
      assert.deepEqual(image.body, images[type]);
    }
  });

  it('names and serves an image by what its bytes are', async () => {
    const res = await upload().attach('image', images.png, {
      filename: 'photo.jpg',
      contentType: 'image/jpeg',
    });

    assert.equal(res.status, 200);
    assert.match(res.body.image, /\.png$/);
    const image = await request(app).get(res.body.image);
    assert.equal(image.headers['content-type'], 'image/png');
  });

  it('refuses a file that only claims to be an image', async () => {
    const before = stored();
    const res = await upload().attach('image', Buffer.from('<script>alert(1)</script>'), {
      filename: 'pixel.png',
      contentType: 'image/png',
    });

    assert.equal(res.status, 400);
    assert.equal(res.body.message, 'Images only!');
    assert.deepEqual(stored(), before);
  });

  it('refuses an image larger than 2 MB, with a clear message', async () => {
    const before = stored();
    const res = await upload().attach('image', tooLarge, 'large.png');

    assert.equal(res.status, 413);
    assert.equal(res.body.message, 'Images can be at most 2 MB');
    assert.deepEqual(stored(), before);
  });

  it('refuses more than one file', async () => {
    const res = await upload()
      .attach('image', images.png, 'one.png')
      .attach('image', images.png, 'two.png');

    assert.equal(res.status, 400);
    assert.equal(res.body.message, 'Too many files');
  });

  it('rejects anonymous uploads', async () => {
    const res = await upload(null).attach('image', images.png, 'pixel.png');

    assert.equal(res.status, 401);
    assert.equal(res.body.message, 'Not authorized, no token');
  });

  it('rejects uploads from shoppers who are not admins', async () => {
    const res = await upload(SHOPPER_ID).attach('image', images.png, 'pixel.png');

    assert.equal(res.status, 401);
    assert.equal(res.body.message, 'Not authorized as an admin');
  });

  it('returns 400 instead of crashing when no file is attached', async () => {
    const res = await upload().field('name', 'no file here');

    assert.equal(res.status, 400);
    assert.equal(res.body.message, 'No image file provided');

    // The server is still up and serving requests
    const after = await upload().attach('image', images.png, 'pixel.png');
    assert.equal(after.status, 200);
  });

  it('answers a disk error with 500, without its message', async (t) => {
    t.mock.method(console, 'error', () => {});
    t.mock.method(fs.promises, 'writeFile', () =>
      Promise.reject(
        Object.assign(
          new Error(`ENOSPC: no space left on device, open '${uploadsDir}/image.png'`),
          { code: 'ENOSPC' }
        )
      )
    );

    const res = await upload().attach('image', images.png, 'pixel.png');
    assert.equal(res.status, 500);
    assert.equal(res.body.message, 'Something went wrong on our side. Please try again');
    assert.doesNotMatch(JSON.stringify(res.body), /ENOSPC|proshop-uploads/);
  });

  it('answers 400 for an upload that was cut off', async () => {
    const before = stored();
    const res = await upload()
      .set('Content-Type', 'multipart/form-data; boundary=XX')
      .send(
        '--XX\r\nContent-Disposition: form-data; name="image"; filename="pixel.png"\r\n' +
          'Content-Type: image/png\r\n\r\n' +
          images.png.toString('latin1')
      );

    assert.equal(res.status, 400);
    assert.equal(res.body.message, 'The upload was incomplete. Please try again');
    assert.deepEqual(stored(), before);
  });

  it("rejects an unexpected file field as the client's mistake", async () => {
    const res = await upload().attach('photo', images.png, 'pixel.png');

    assert.equal(res.status, 400);
    assert.equal(res.body.message, 'Unexpected file field');
  });

  it('rejects files that are not images', async () => {
    const res = await upload().attach('image', Buffer.from('hello'), {
      filename: 'notes.txt',
      contentType: 'text/plain',
    });

    assert.equal(res.status, 400);
    assert.equal(res.body.message, 'Images only!');
  });

  it('rejects a mismatched extension and mime type', async () => {
    const wrongType = await upload().attach('image', Buffer.from('hello'), {
      filename: 'pixel.jpg',
      contentType: 'text/plain',
    });
    const wrongExt = await upload().attach('image', images.png, {
      filename: 'pixel.gif',
      contentType: 'image/png',
    });

    assert.equal(wrongType.status, 400);
    assert.equal(wrongType.body.message, 'Images only!');
    assert.equal(wrongExt.status, 400);
    assert.equal(wrongExt.body.message, 'Images only!');
  });
});

describe('GET /uploads/<name>, kept on disk', () => {
  it("answers 404 for an image that doesn't exist, not the shop's page", async () => {
    for (const url of [
      '/uploads/image-1-000000000000.png',
      '/uploads/',
      '/uploads/a/b.png',
      '/uploads/..%2F..%2Fpackage.json',
    ]) {
      const res = await request(app).get(url);
      assert.equal(res.status, 404, url);
      assert.match(res.headers['content-type'], /json/, url);
      assert.doesNotMatch(res.text, /proshop<\/body>/, url);
    }
  });

  it('serves only images from the folder', async () => {
    fs.writeFileSync(path.join(uploadsDir, 'notes.html'), '<script>alert(1)</script>');
    fs.mkdirSync(path.join(uploadsDir, 'folder.png'));

    assert.equal((await request(app).get('/uploads/notes.html')).status, 404);
    assert.equal((await request(app).get('/uploads/folder.png')).status, 404);
  });

  it('still serves the shop\'s pages', async () => {
    const res = await request(app).get('/product/123');
    assert.equal(res.status, 200);
    assert.match(res.headers['content-type'], /html/);
  });
});
