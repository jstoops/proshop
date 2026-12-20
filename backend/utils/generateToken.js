import jwt from 'jsonwebtoken';

// `user` is the signed-in user: the token records their id and sessionVersion
const generateToken = (res, user) => {
  const token = jwt.sign(
    { userId: user._id, session: user.sessionVersion ?? 0 },
    process.env.JWT_SECRET,
    { expiresIn: '30d' }
  );

  // Set JWT as an HTTP-Only cookie
  res.cookie('jwt', token, {
    httpOnly: true,
    secure: process.env.NODE_ENV !== 'development', // Use secure cookies in production
    sameSite: 'strict', // Prevent CSRF attacks
    maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days
  });
};

export default generateToken;
