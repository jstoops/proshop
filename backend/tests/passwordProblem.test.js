import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import passwordProblem from '../utils/passwordProblem.js';

describe('passwordProblem', () => {
  it('accepts 8 to 64 characters of any kind', () => {
    for (const password of [
      'tulip-ox',
      'correct horse battery staple',
      'x'.repeat(64),
      'ünïcödé-pässwörd',
      '😀😀😀😀😀😀😀😀',
    ]) {
      assert.equal(passwordProblem(password), null, password);
    }
  });

  it('asks for a password when there is none, or it is not text', () => {
    for (const password of [undefined, null, '', 12345678, { $ne: null }]) {
      assert.equal(passwordProblem(password), 'Please enter a password');
    }
  });

  it('refuses fewer than 8 characters, counting an emoji as one', () => {
    for (const password of ['a', '1234567', '😀😀😀😀😀😀😀']) {
      assert.equal(
        passwordProblem(password),
        'Password must be at least 8 characters'
      );
    }
  });

  it('refuses more than 64 characters, or more than bcrypt reads', () => {
    assert.equal(
      passwordProblem('x'.repeat(65)),
      'Password must be at most 64 characters'
    );
    // 37 characters of 2 bytes each: 74 bytes, past bcrypt's 72
    assert.equal(
      passwordProblem('é'.repeat(37)),
      'Password is too long: use fewer accented letters or symbols'
    );
  });

  it('refuses common passwords, in any case', () => {
    for (const password of ['password1', '12345678', 'Qwertyuiop', 'PASSWORD1']) {
      assert.equal(
        passwordProblem(password),
        'This password is too common. Please choose another'
      );
    }
  });

  it("refuses the account's email", () => {
    assert.equal(
      passwordProblem('Jane@Example.com', { email: 'jane@example.com' }),
      "Password can't be your email address"
    );
    assert.equal(
      passwordProblem('jane@example.com.au', { email: 'jane@example.com' }),
      null
    );
  });
});
