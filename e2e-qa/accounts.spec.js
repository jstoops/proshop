import User from '../backend/models/userModel.js';
import { expect, signIn, test } from './fixtures.js';
import { createAccount, testEmail } from './testData.js';

// Reads the database as it is, without the model's lowercasing
const storedEmails = async (email) =>
  (
    await User.collection
      .find({ email: { $regex: `^${email.replaceAll('.', '\\.')}$`, $options: 'i' } })
      .toArray()
  ).map((user) => user.email);

test('signs in with the email typed in a different case', async ({ page }) => {
  const jane = await createAccount('Jane');

  // Checks that the header shows the account's name
  await signIn(page, { ...jane, email: jane.email.toUpperCase() });
});

test('refuses to register with a common password', async ({ page }) => {
  const email = testEmail('Common');

  await page.goto('/register');
  await page.getByLabel('Name').fill('QA Common');
  await page.getByLabel('Email Address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill('password1');
  await page.getByLabel('Confirm Password').fill('password1');
  await page.getByRole('button', { name: 'Register' }).click();

  await expect(
    page.getByText('This password is too common. Please choose another')
  ).toBeVisible();
  expect(await storedEmails(email)).toEqual([]);
});

test('refuses to register an existing email in a different case', async ({ page }) => {
  const jane = await createAccount('Jane');

  await page.goto('/register');
  await page.getByLabel('Name').fill('QA Impostor');
  await page.getByLabel('Email Address').fill(jane.email.toUpperCase());
  await page.getByLabel('Password', { exact: true }).fill('s3cret-pass');
  await page.getByLabel('Confirm Password').fill('s3cret-pass');
  await page.getByRole('button', { name: 'Register' }).click();

  await expect(page.getByText('User already exists')).toBeVisible();
  expect(await storedEmails(jane.email)).toEqual([jane.email]);
});

test("refuses a profile email that is another account's, in any case", async ({ openShop }) => {
  const jane = await createAccount('Jane');
  const { account: sam, page } = await openShop('Sam');

  await page.goto('/profile');
  await page.getByLabel('Email Address').fill(jane.email.toUpperCase());
  await page.getByLabel('Current Password').fill(sam.password);
  await page.getByRole('button', { name: 'Update' }).click();
  await expect(page.getByText('Email already in use')).toBeVisible();
  expect(await storedEmails(jane.email)).toEqual([jane.email]);
  expect(await storedEmails(sam.email)).toEqual([sam.email]);

  // A free one is accepted, and stored lowercased
  const free = testEmail('Samuel');
  await page.getByLabel('Email Address').fill(free.toUpperCase());
  await page.getByRole('button', { name: 'Update' }).click();
  await expect(page.getByText('Profile updated successfully')).toBeVisible();
  expect(await storedEmails(free)).toEqual([free]);
});

test('asks for the current password to change the email or password', async ({ openShop }) => {
  const { account, page } = await openShop('Kim');
  const changed = testEmail('Kimberly');

  await page.goto('/profile');
  await page.getByLabel('Email Address').fill(changed);
  await page.getByRole('button', { name: 'Update' }).click();
  await expect(
    page.getByText('Enter your current password to change your email or password')
  ).toBeVisible();

  await page.getByLabel('Current Password').fill('not-my-password');
  await page.getByRole('button', { name: 'Update' }).click();
  await expect(page.getByText('Current password is incorrect')).toBeVisible();
  expect(await storedEmails(changed)).toEqual([]);

  await page.getByLabel('Current Password').fill(account.password);
  await page.getByRole('button', { name: 'Update' }).click();
  await expect(page.getByText('Profile updated successfully')).toBeVisible();
  expect(await storedEmails(changed)).toEqual([changed]);
});

test("signing out ends the account's sessions in other browsers", async ({ openShop }) => {
  const laptop = await openShop('Lee');
  const phone = await openShop(laptop.account);
  expect((await phone.api.get('/api/users/profile')).status()).toBe(200);

  await laptop.page.getByRole('button', { name: laptop.account.name }).click();
  await laptop.page.getByText('Logout').click();
  await expect(laptop.page).toHaveURL(/\/login/);

  const ended = await phone.api.get('/api/users/profile');
  expect(ended.status()).toBe(401);
  expect((await ended.json()).message).toBe('Not authorized, session ended');
});

// Both pass the "already exists" check, so this relies on the database's
// unique index on email
test('makes one account when the same email registers twice at once', async ({ request }) => {
  const email = testEmail('Race');

  const responses = await Promise.all(
    [email, email.toUpperCase()].map((typed) =>
      request.post('/api/users', {
        data: { name: 'QA Race', email: typed, password: 's3cret-pass' },
      })
    )
  );

  expect(responses.map((response) => response.status()).sort()).toEqual([201, 400]);
  expect(await storedEmails(email)).toEqual([email]);
});
