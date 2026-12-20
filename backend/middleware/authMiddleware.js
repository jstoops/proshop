import jwt from 'jsonwebtoken';
import asyncHandler from './asyncHandler.js';
import User from '../models/userModel.js';

// User must be authenticated
const protect = asyncHandler(async (req, res, next) => {
  let token;

  // Read JWT from the 'jwt' cookie
  token = req.cookies.jwt;

  if (!token) {
    res.status(401);
    throw new Error('Not authorized, no token');
  }

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch (error) {
    res.status(401);
    throw new Error('Not authorized, token failed');
  }

  req.user = await User.findById(decoded.userId).select('-password');

  // The token is valid but its user has since been deleted
  if (!req.user) {
    res.status(401);
    throw new Error('Not authorized, user not found');
  }

  // The user has signed out or changed their password since this token was
  // made. Tokens from before sessionVersion existed have none, as accounts
  // from then start at 0
  if ((decoded.session ?? 0) !== (req.user.sessionVersion ?? 0)) {
    res.status(401);
    throw new Error('Not authorized, session ended');
  }

  next();
});

// User must be an admin
const admin = (req, res, next) => {
  if (req.user && req.user.isAdmin) {
    next();
  } else {
    res.status(401);
    throw new Error('Not authorized as an admin');
  }
};

export { protect, admin };
