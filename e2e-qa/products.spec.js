import { randomUUID } from 'node:crypto';
import Image from '../backend/models/imageModel.js';
import Product from '../backend/models/productModel.js';
import { expect, test } from './fixtures.js';
import { createProduct } from './testData.js';

async function search(page, keyword) {
  await page.getByPlaceholder('Search Products...').fill(keyword);
  await page.getByRole('button', { name: 'Search' }).click();
  await expect(page).toHaveURL(/\/search\//);
}

test('an admin creates, edits and deletes a product', async ({ admin, openShop }) => {
  const { page, api } = await openShop(admin);
  page.on('dialog', (dialog) => dialog.accept());

  await page.goto('/admin/productlist');
  const [created] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().endsWith('/api/products') && response.request().method() === 'POST'
    ),
    page.getByRole('button', { name: 'Create Product' }).click(),
  ]);
  const { _id } = await created.json();
  await expect(page.getByText('Product created')).toBeVisible();

  await page.goto(`/admin/product/${_id}/edit`);
  await page.getByLabel('Name').fill(`QA edited ${_id}`);
  await page.getByLabel('Price').fill('1234.5');
  await page.getByLabel('Count In Stock').fill('4');
  await page.getByRole('button', { name: 'Update' }).click();
  await expect(page.getByText('Product updated')).toBeVisible();
  // Numbers, though the form sends strings; and the rest is left as it was
  expect(await Product.findById(_id).lean()).toMatchObject({
    name: `QA edited ${_id}`,
    price: 1234.5,
    countInStock: 4,
    brand: 'Sample brand',
  });
  await page.goto(`/product/${_id}`);
  await expect(page.getByText('Price: $1,234.50')).toBeVisible();

  expect((await api.delete(`/api/products/${_id}`)).status()).toBe(200);
  expect(await Product.findById(_id)).toBeNull();
});

test('an admin uploads a product image, which the shop serves back', async ({
  admin,
  openShop,
}) => {
  const product = await createProduct(admin);
  const { page, api } = await openShop(admin);
  // A real 1x1 png
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64'
  );

  await page.goto(`/admin/product/${product._id}/edit`);
  await page
    .getByLabel('Choose image file')
    .setInputFiles({ name: 'pixel.png', mimeType: 'image/png', buffer: png });
  await expect(page.getByText('Image uploaded successfully')).toBeVisible();
  const address = await page.getByLabel('Image', { exact: true }).inputValue();
  expect(address).toMatch(/^\/uploads\/image-[\w-]+\.png$/);
  await page.getByRole('button', { name: 'Update' }).click();
  await expect(page.getByText('Product updated')).toBeVisible();

  // Kept in the database, as the uploader's, so cleaning up removes it
  const name = address.split('/').pop();
  expect((await Image.findOne({ name })).user.toString()).toBe(admin._id.toString());

  const image = await api.get(address);
  expect(image.status()).toBe(200);
  expect(image.headers()['content-type']).toBe('image/png');
  expect(Buffer.compare(await image.body(), png)).toBe(0);

  // The product page shows it
  await page.goto(`/product/${product._id}`);
  const shown = page.getByRole('img', { name: product.name }).first();
  await expect(shown).toHaveAttribute('src', address);
  await expect.poll(() => shown.evaluate((img) => img.complete && img.naturalWidth)).toBe(1);

  // An image that isn't there is a 404, not the shop's page
  expect((await api.get('/uploads/image-0-000000000000.png')).status()).toBe(404);
});

test('a shopper reviews a product once', async ({ admin, openShop }) => {
  const product = await createProduct(admin);
  const { account, page } = await openShop('Ann');
  const review = async (rating, comment) => {
    await page.getByLabel('Rating').selectOption(rating);
    await page.getByLabel('Comment').fill(comment);
    await page.getByRole('button', { name: 'Submit' }).click();
  };

  await page.goto(`/product/${product._id}`);
  await review('4', 'Works well');
  await expect(page.getByText('Review created successfully')).toBeVisible();
  await expect(page.locator('p').filter({ hasText: 'Works well' })).toBeVisible();
  await review('1', 'Changed my mind');
  await expect(page.getByText('Product already reviewed')).toBeVisible();

  const stored = await Product.findById(product._id);
  expect(stored).toMatchObject({ rating: 4, numReviews: 1 });
  expect(stored.reviews).toHaveLength(1);
  expect(stored.reviews[0].user.toString()).toBe(account._id.toString());
});

test('search matches special characters as they are typed', async ({ page, admin }) => {
  const product = await createProduct(admin, { label: 'cable (50% off) .*' });
  const ending = product.name.split('cable ')[1]; // "(50% off) .* 1a2b3c4d"

  await page.goto('/');
  await search(page, ending);
  await expect(page.getByRole('link', { name: product.name })).toBeVisible();

  // As a pattern this would match it
  await search(page, ending.replace('(50% off) .* ', 'off.*'));
  await expect(page.getByText('No products found')).toBeVisible();
});

test('search results run over two pages', async ({ page, admin }) => {
  const keyword = `QA paged ${randomUUID().slice(0, 8)}`;
  const names = Array.from({ length: 9 }, (_, i) => `${keyword} no. ${i + 1}`);
  await Promise.all(names.map((name) => createProduct(admin, { name })));
  const shown = async () =>
    (await page.locator('.product-title').allInnerTexts()).map((text) => text.trim());

  await page.goto('/');
  await search(page, keyword);
  await expect(page.locator('.product-title')).toHaveCount(8);
  const firstPage = await shown();
  await page.locator('.pagination').getByRole('link', { name: '2' }).click();
  await expect(page.locator('.product-title')).toHaveCount(1);

  expect([...firstPage, ...(await shown())].sort()).toEqual(names.sort());
});
