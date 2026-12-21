import jwt from 'jsonwebtoken';
import asyncHandler from '../middleware/asyncHandler.js';
import generateToken from '../utils/generateToken.js';
import { csrfTokenFor } from '../utils/csrfToken.js';
import User from '../models/userModel.js';
import normalizeEmail from '../utils/normalizeEmail.js';
import passwordProblem from '../utils/passwordProblem.js';

// @desc    Auth user & get token
// @route   POST /api/users/auth
// @access  Public
const authUser = asyncHandler(async (req, res) => {
  const email = normalizeEmail(req.body.email);
  const { password } = req.body;

  // Only strings are looked up or compared: an object could act as a query
  // operator, and bcrypt throws on one
  const user =
    email && typeof password === 'string'
      ? await User.findOne({ email })
      : null;

  if (user && (await user.matchPassword(password))) {
    const csrfToken = generateToken(res, user);

    res.json({
      _id: user._id,
      name: user.name,
      email: user.email,
      isAdmin: user.isAdmin,
      csrfToken,
    });
  } else {
    res.status(401);
    throw new Error('Invalid email or password');
  }
});

// @desc    Register a new user
// @route   POST /api/users
// @access  Public
const registerUser = asyncHandler(async (req, res) => {
  const { name, password } = req.body;
  const email = normalizeEmail(req.body.email);

  const problem = passwordProblem(password, { email });
  if (problem) {
    res.status(400);
    throw new Error(problem);
  }

  // A missing email is left to the model's required check (400)
  const userExists = email ? await User.findOne({ email }) : null;

  if (userExists) {
    res.status(400);
    throw new Error('User already exists');
  }

  const user = await User.create({
    name,
    email,
    password,
  });

  if (user) {
    const csrfToken = generateToken(res, user);

    res.status(201).json({
      _id: user._id,
      name: user.name,
      email: user.email,
      isAdmin: user.isAdmin,
      csrfToken,
    });
  } else {
    res.status(400);
    throw new Error('Invalid user data');
  }
});

// @desc    Logout user / clear cookie, and end the user's other sessions
// @route   POST /api/users/logout
// @access  Public
const logoutUser = asyncHandler(async (req, res) => {
  // A copy of the token (another device, or a stolen cookie) would otherwise
  // stay valid for 30 days. Only a token that is still current ends the
  // sessions, so an old copy can't keep signing the user out
  let decoded;
  try {
    decoded = jwt.verify(req.cookies.jwt, process.env.JWT_SECRET);
  } catch {
    decoded = null;
  }
  if (decoded) {
    await User.updateOne(
      {
        _id: decoded.userId,
        // Accounts from before sessionVersion existed have none stored
        sessionVersion: decoded.session ? decoded.session : { $in: [0, null] },
      },
      { $inc: { sessionVersion: 1 } }
    );
  }

  res.clearCookie('jwt');
  res.status(200).json({ message: 'Logged out successfully' });
});

// @desc    Get user profile
// @route   GET /api/users/profile
// @access  Private
const getUserProfile = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id);

  if (user) {
    res.json({
      _id: user._id,
      name: user.name,
      email: user.email,
      isAdmin: user.isAdmin,
    });
  } else {
    res.status(404);
    throw new Error('User not found');
  }
});

// @desc    Update user profile
// @route   PUT /api/users/profile
// @access  Private
const updateUserProfile = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id);

  if (user) {
    const email = normalizeEmail(req.body.email);
    const changesEmail = Boolean(email) && email !== user.email;
    const changesPassword = Boolean(req.body.password);

    if (changesPassword) {
      const problem = passwordProblem(req.body.password, {
        email: email || user.email,
      });
      if (problem) {
        res.status(400);
        throw new Error(problem);
      }
    }

    // Someone using a session that isn't theirs (a shared computer, a stolen
    // cookie) mustn't be able to take the account over
    if (changesEmail || changesPassword) {
      const { currentPassword } = req.body;
      if (typeof currentPassword !== 'string' || currentPassword === '') {
        res.status(400);
        throw new Error(
          'Enter your current password to change your email or password'
        );
      }
      if (!(await user.matchPassword(currentPassword))) {
        // Counted by currentPasswordLimiter
        res.locals.wrongPassword = true;
        res.status(400);
        throw new Error('Current password is incorrect');
      }
    }

    user.name = req.body.name || user.name;
    user.email = email || user.email;

    if (changesPassword) {
      user.password = req.body.password;
      // Ends the user's other sessions; this one gets a new token below
      user.sessionVersion += 1;
    }

    const updatedUser = await user.save();
    // The page keeps what this returns, token included
    const csrfToken = changesPassword
      ? generateToken(res, updatedUser)
      : csrfTokenFor(req.cookies.jwt);

    res.json({
      _id: updatedUser._id,
      name: updatedUser.name,
      email: updatedUser.email,
      isAdmin: updatedUser.isAdmin,
      csrfToken,
    });
  } else {
    res.status(404);
    throw new Error('User not found');
  }
});

// @desc    Get all users
// @route   GET /api/users
// @access  Private/Admin
const getUsers = asyncHandler(async (req, res) => {
  const users = await User.find({}).select('-password -sessionVersion');
  res.json(users);
});

// @desc    Delete user
// @route   DELETE /api/users/:id
// @access  Private/Admin
const deleteUser = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id);

  if (user) {
    if (user.isAdmin) {
      res.status(400);
      throw new Error('Can not delete admin user');
    }
    await User.deleteOne({ _id: user._id });
    res.json({ message: 'User removed' });
  } else {
    res.status(404);
    throw new Error('User not found');
  }
});

// @desc    Get user by ID
// @route   GET /api/users/:id
// @access  Private/Admin
const getUserById = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id).select(
    '-password -sessionVersion'
  );

  if (user) {
    res.json(user);
  } else {
    res.status(404);
    throw new Error('User not found');
  }
});
// @desc    Update user
// @route   PUT /api/users/:id
// @access  Private/Admin
const updateUser = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id);

  if (user) {
    user.name = req.body.name || user.name;
    user.email = normalizeEmail(req.body.email) || user.email;
    user.isAdmin = Boolean(req.body.isAdmin);

    const updatedUser = await user.save();

    res.json({
      _id: updatedUser._id,
      name: updatedUser.name,
      email: updatedUser.email,
      isAdmin: updatedUser.isAdmin,
    });
  } else {
    res.status(404);
    throw new Error('User not found');
  }
});

export {
  authUser,
  registerUser,
  logoutUser,
  getUserProfile,
  updateUserProfile,
  getUsers,
  deleteUser,
  getUserById,
  updateUser,
};
