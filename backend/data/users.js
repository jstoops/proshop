import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';

// The demo accounts. They get random passwords when they're created (see
// withRandomPasswords): the repository is public, so a password written here
// would let anyone sign in, as the admin too
const users = [
  {
    name: 'Admin User',
    email: 'admin@email.com',
    isAdmin: true,
  },
  {
    name: 'John Doe',
    email: 'john@email.com',
  },
  {
    name: 'Jane Doe',
    email: 'jane@email.com',
  },
];

/**
 * Gives each account a new random password: 16 characters, about 96 bits.
 *
 * @returns {{ users: object[], logins: { email: string, password: string }[] }}
 * The accounts with their passwords hashed (insertMany doesn't run the
 * model's hashing), and the passwords to sign in with
 */
export function withRandomPasswords(accounts = users) {
  const logins = accounts.map(({ email }) => ({
    email,
    password: randomBytes(12).toString('base64url'),
  }));
  return {
    users: accounts.map((account, i) => ({
      ...account,
      password: bcrypt.hashSync(logins[i].password, 10),
    })),
    logins,
  };
}

export default users;
