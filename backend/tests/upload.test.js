import { after, before, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { Writable } from 'node:stream';
import path from 'path';
import jwt from 'jsonwebtoken';
import request from 'supertest';

process.env.NODE_ENV = 'development';
process.env.JWT_SECRET = 'upload-secret';
process.env.PAYPAL_CLIENT_ID = 'paypal-client';
process.env.PAYPAL_APP_SECRET = 'paypal-secret';
process.env.PAYPAL_API_URL = 'https://paypal.test';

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

const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

const createdFiles = [];

describe('POST /api/upload', () => {
  before(() => {
    // Stand in for the database: protect() looks the session user up by id
    mock.method(User, 'findById', (id) => ({
      select: () => Promise.resolve(users[id] ?? null),
    }));
  });

  after(() => {
    mock.restoreAll();
    for (const file of createdFiles) {
      fs.rmSync(file, { force: true });
    }
  });

  it('stores a png and returns its public path', async () => {
    const res = await upload()
      .attach('image', png, 'pixel.png');

    assert.equal(res.status, 200);
    assert.equal(res.body.message, 'Image uploaded successfully');
    assert.match(res.body.image, /^\/uploads\/image-\d+\.png$/);

    const diskPath = path.resolve(res.body.image.slice(1));
    createdFiles.push(diskPath);
    assert.equal(fs.existsSync(diskPath), true);

    // The address works in a browser
    const image = await request(app).get(res.body.image);
    assert.equal(image.status, 200);
    assert.equal(image.headers['content-type'], 'image/png');
    assert.deepEqual(image.body, png);
  });

  it('accepts jpeg and webp images', async () => {
    const jpeg = await upload()
      .attach('image', png, { filename: 'pixel.jpg', contentType: 'image/jpeg' });
    const webp = await upload()
      .attach('image', png, { filename: 'pixel.webp', contentType: 'image/webp' });

    assert.equal(jpeg.status, 200);
    assert.match(jpeg.body.image, /\.jpg$/);
    assert.equal(webp.status, 200);
    assert.match(webp.body.image, /\.webp$/);

    createdFiles.push(path.resolve(jpeg.body.image.slice(1)));
    createdFiles.push(path.resolve(webp.body.image.slice(1)));
  });

  it('rejects anonymous uploads', async () => {
    const res = await upload(null).attach('image', png, 'pixel.png');

    assert.equal(res.status, 401);
    assert.equal(res.body.message, 'Not authorized, no token');
  });

  it('rejects uploads from shoppers who are not admins', async () => {
    const res = await upload(SHOPPER_ID).attach('image', png, 'pixel.png');

    assert.equal(res.status, 401);
    assert.equal(res.body.message, 'Not authorized as an admin');
  });

  it('returns 400 instead of crashing when no file is attached', async () => {
    const res = await upload().field('name', 'no file here');

    assert.equal(res.status, 400);
    assert.equal(res.body.message, 'No image file provided');

    // The server is still up and serving requests
    const after = await upload().attach('image', png, 'pixel.png');
    assert.equal(after.status, 200);
    createdFiles.push(path.resolve(after.body.image.slice(1)));
  });

  it("answers a disk error with 500, without its message in production", async (t) => {
    t.mock.method(console, 'error', () => {});
    t.mock.method(fs, 'createWriteStream', () =>
      new Writable({
        write(chunk, encoding, callback) {
          callback(
            Object.assign(
              new Error("ENOSPC: no space left on device, write '/srv/shop/uploads/image.png'"),
              { code: 'ENOSPC' }
            )
          );
        },
      })
    );

    process.env.NODE_ENV = 'production';
    try {
      const res = await upload().attach('image', png, 'pixel.png');
      assert.equal(res.status, 500);
      assert.equal(res.body.message, 'Something went wrong on our side. Please try again');
      assert.doesNotMatch(JSON.stringify(res.body), /ENOSPC|uploads/);
    } finally {
      process.env.NODE_ENV = 'development';
    }
  });

  it('rejects an unexpected file field as the client\'s mistake', async () => {
    const res = await upload().attach('photo', png, 'pixel.png');

    assert.equal(res.status, 400);
    assert.equal(res.body.message, 'Unexpected file field');
  });

  it('rejects files that are not images', async () => {
    const res = await upload()
      .attach('image', Buffer.from('hello'), {
        filename: 'notes.txt',
        contentType: 'text/plain',
      });

    assert.equal(res.status, 400);
    assert.equal(res.body.message, 'Images only!');
  });

  it('rejects a mismatched extension and mime type', async () => {
    const wrongType = await upload()
      .attach('image', Buffer.from('hello'), {
        filename: 'pixel.jpg',
        contentType: 'text/plain',
      });
    const wrongExt = await upload()
      .attach('image', png, {
        filename: 'pixel.gif',
        contentType: 'image/png',
      });

    assert.equal(wrongType.status, 400);
    assert.equal(wrongType.body.message, 'Images only!');
    assert.equal(wrongExt.status, 400);
    assert.equal(wrongExt.body.message, 'Images only!');
  });
});
