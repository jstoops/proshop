// Uploading product images and serving them back, with IMAGE_STORAGE=mongodb
// (the default), in production mode. Needs MongoDB, so in a cloud session it
// only runs in CI. The checks that don't depend on where images are kept are
// in upload.test.js.
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import fs from 'fs';
import path from 'path';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { startDb, stopDb } from './helpers/db.js';
import { images, tooLarge } from './helpers/images.js';

const buildDir = path.resolve('frontend/build');
const indexPath = path.join(buildDir, 'index.html');
const buildExisted = fs.existsSync(buildDir);

process.env.NODE_ENV = 'production';
process.env.PROXY_HOPS = '0';
process.env.JWT_SECRET = 'upload-secret-of-at-least-32-bytes!';
process.env.PAYPAL_CLIENT_ID = 'paypal-client';
process.env.PAYPAL_APP_SECRET = 'paypal-secret';
process.env.PAYPAL_API_URL = 'https://paypal.test';
delete process.env.IMAGE_STORAGE;
delete process.env.UPLOADS_DIR;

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
const { default: Image } = await import('../models/imageModel.js');
const { csrfTokenFor } = await import('../utils/csrfToken.js');

// The admin's session cookie, and its CSRF token, as the shop's pages send them
let adminCookie;
let adminCsrfToken;
const asAdmin = (req) =>
  req.set('Cookie', adminCookie).set('X-CSRF-Token', adminCsrfToken);

function upload() {
  return asAdmin(request(app).post('/api/upload'));
}

describe('product images kept in MongoDB', () => {
  let admin;

  before(async () => {
    await startDb();
    admin = await User.create({
      name: 'Admin',
      email: 'admin@example.com',
      password: randomUUID(),
      isAdmin: true,
    });
    const session = jwt.sign({ userId: admin._id }, process.env.JWT_SECRET);
    adminCookie = `jwt=${session}`;
    adminCsrfToken = csrfTokenFor(session);
  });

  after(async () => {
    await stopDb();
    if (!buildExisted) {
      fs.rmSync(buildDir, { recursive: true, force: true });
    } else if (!indexExisted) {
      fs.rmSync(indexPath, { force: true });
    }
  });

  it('stores an image with who uploaded it, and serves it back', async () => {
    const res = await upload().attach('image', images.png, 'pixel.png');

    assert.equal(res.status, 200);
    assert.match(res.body.image, /^\/uploads\/image-\d+-[0-9a-f]{12}\.png$/);
    const name = res.body.image.split('/').pop();
    const saved = await Image.findOne({ name });
    assert.equal(saved.contentType, 'image/png');
    assert.equal(saved.user.toString(), admin._id.toString());
    assert.deepEqual(Buffer.from(saved.data), images.png);

    const image = await request(app).get(res.body.image);
    assert.equal(image.status, 200);
    assert.equal(image.headers['content-type'], 'image/png');
    assert.match(image.headers['cache-control'], /max-age=31536000/);
    assert.deepEqual(image.body, images.png);
  });

  it('serves jpeg and webp images with their own type', async () => {
    for (const [type, contentType] of [
      ['jpg', 'image/jpeg'],
      ['webp', 'image/webp'],
    ]) {
      const res = await upload().attach('image', images[type], {
        filename: `pixel.${type}`,
        contentType,
      });
      assert.equal(res.status, 200);

      const image = await request(app).get(res.body.image).buffer(true);
      assert.equal(image.headers['content-type'], contentType);
      assert.deepEqual(image.body, images[type]);
    }
  });

  it('stores nothing for a file that is too large or not an image', async () => {
    const before = await Image.countDocuments();

    const large = await upload().attach('image', tooLarge, 'large.png');
    const fake = await upload().attach('image', Buffer.from('hello'), {
      filename: 'pixel.png',
      contentType: 'image/png',
    });

    assert.equal(large.status, 413);
    assert.equal(large.body.message, 'Images can be at most 2 MB');
    assert.equal(fake.status, 400);
    assert.equal(await Image.countDocuments(), before);
  });

  it("answers 404 for an image that doesn't exist, not the shop's page", async () => {
    const res = await request(app).get('/uploads/image-1-000000000000.png');

    assert.equal(res.status, 404);
    assert.match(res.headers['content-type'], /json/);
  });

  it('keeps the image when its product is deleted, for the orders that show it', async () => {
    const { body: uploaded } = await upload().attach('image', images.png, 'pixel.png');
    const { body: product } = await asAdmin(request(app).post('/api/products'));
    await asAdmin(request(app).put(`/api/products/${product._id}`))
      .send({ image: uploaded.image })
      .expect(200);

    await asAdmin(request(app).delete(`/api/products/${product._id}`)).expect(200);

    const image = await request(app).get(uploaded.image);
    assert.equal(image.status, 200);
    assert.deepEqual(image.body, images.png);
  });

  it('has an index on the uploader, for removing test data', async () => {
    const keys = (await Image.listIndexes()).map((index) => JSON.stringify(index.key));
    assert.ok(keys.includes('{"name":1}'));
    assert.ok(keys.includes('{"user":1}'));
  });
});
