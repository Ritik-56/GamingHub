import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { DEFAULT_AVATAR_ID, VALID_AVATAR_IDS } from '../config/xp.js';

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      maxlength: 100,
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, 'Invalid email format'],
    },
    phone: {
      type: String,
      trim: true,
      maxlength: 20,
    },
    password: {
      type: String,
      required: [true, 'Password is required'],
      minlength: 6,
      select: false,
    },
    xp: {
      type: Number,
      default: 0,
      min: 0,
    },
    username: {
      type: String,
      trim: true,
      minlength: 3,
      maxlength: 20,
      match: [/^[a-zA-Z0-9_]+$/, 'Username may contain only letters, numbers, and underscores'],
      default: undefined,
    },
    usernameLower: {
      type: String,
      trim: true,
      lowercase: true,
      default: undefined,
    },
    avatar: {
      type: String,
      enum: VALID_AVATAR_IDS,
      default: DEFAULT_AVATAR_ID,
    },
    bio: {
      type: String,
      trim: true,
      maxlength: 150,
      default: '',
    },
    favouriteGames: {
      type: [String],
      default: [],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length <= 5,
        message: 'Maximum 5 favourite games allowed',
      },
    },
  },
  {
    timestamps: true,
  }
);

userSchema.index({ xp: -1, createdAt: 1, _id: 1 });
userSchema.index({ usernameLower: 1 }, { unique: true, sparse: true });

userSchema.pre('save', async function (next) {
  if (!this.isModified('password')) return next();
  this.password = await bcrypt.hash(this.password, 12);
  next();
});

userSchema.methods.comparePassword = async function (candidatePassword) {
  return bcrypt.compare(candidatePassword, this.password);
};

userSchema.methods.toSafeObject = function () {
  const obj = this.toObject();
  delete obj.password;
  delete obj.usernameLower;
  if (!obj.avatar) obj.avatar = DEFAULT_AVATAR_ID;
  if (obj.bio == null) obj.bio = '';
  if (!Array.isArray(obj.favouriteGames)) obj.favouriteGames = [];
  return obj;
};

const User = mongoose.model('User', userSchema);

export default User;
