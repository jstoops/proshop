import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import maxLength from '../utils/maxLength.js';

const userSchema = mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      maxlength: maxLength('Name', 50),
    },
    email: {
      type: String,
      required: true,
      unique: true,
      // The longest an email address can be
      maxlength: maxLength('Email', 254),
      // Stored trimmed and lowercased, so letter case can't make two accounts
      // (see utils/normalizeEmail.js, which the controllers use for lookups)
      trim: true,
      lowercase: true,
    },
    password: {
      type: String,
      required: true,
    },
    isAdmin: {
      type: Boolean,
      required: true,
      default: false,
    },
    // Each sign-in token records this number. Signing out or changing the
    // password raises it, which ends every session that has an older one
    // (see middleware/authMiddleware.js)
    sessionVersion: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
  }
);

// Match user entered password to hashed password in database
userSchema.methods.matchPassword = async function (enteredPassword) {
  return await bcrypt.compare(enteredPassword, this.password);
};

// Encrypt password using bcrypt
userSchema.pre('save', async function () {
  if (!this.isModified('password')) {
    return;
  }

  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
});

const User = mongoose.model('User', userSchema);

export default User;
