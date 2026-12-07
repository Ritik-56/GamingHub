import { Router } from 'express';
import { body, validationResult } from 'express-validator';
import User from '../models/User.js';
import CafeMembership from '../models/CafeMembership.js';
import { authenticate, signToken } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { VALID_AVATAR_IDS } from '../config/xp.js';

const router = Router();

// Roles that are considered "staff / admin"
const STAFF_ROLES = ['OWNER', 'MANAGER', 'STAFF'];

const validate = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    const message = errors.array().map((e) => e.msg).join(', ');
    return next(new AppError(message, 400));
  }
  next();
};

// ---------------------------------------------------------------------------
// POST /api/auth/register
//
// scope (body, optional): 'customer' | 'admin'  — defaults to 'customer'
//   • 'customer'  → creates a plain user account; the caller expects to use it
//                   only as a customer (no café membership).
//   • 'admin'     → same DB operation, but signals owner intent.
//
// Note: registration just creates a User document. The "owner" role is
// assigned only when the user creates a café (CafeMembership with role=OWNER).
// We do NOT store a global role on the User model — roles live in memberships.
// ---------------------------------------------------------------------------
router.post(
  '/register',
  [
    body('name').trim().notEmpty().withMessage('Name is required'),
    body('email').isEmail().withMessage('Valid email is required'),
    body('phone').optional().trim(),
    body('password')
      .isLength({ min: 6 })
      .withMessage('Password must be at least 6 characters'),
    body('scope')
      .optional()
      .isIn(['customer', 'admin'])
      .withMessage('scope must be customer or admin'),
  ],
  validate,
  async (req, res, next) => {
    try {
      const { name, email, phone, password, scope = 'customer' } = req.body;

      const existingUser = await User.findOne({ email });
      if (existingUser) {
        // If registering as admin but user already has a staff membership,
        // tell them to use the login form instead.
        if (scope === 'admin') {
          throw new AppError(
            'An account with this email already exists. Please sign in instead.',
            409
          );
        }
        // For customer scope: same message (no role leak).
        throw new AppError('Email already registered', 409);
      }

      const user = await User.create({ name, email, phone, password });
      const token = signToken(user._id, scope);

      res.status(201).json({
        status: 'success',
        data: {
          token,
          user: user.toSafeObject(),
          scope,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

// ---------------------------------------------------------------------------
// POST /api/auth/login
//
// scope (body, required): 'customer' | 'admin'
//   • 'customer'  → login succeeds ONLY if the user has NO active staff/owner
//                   membership (OWNER, MANAGER, STAFF) in any café.
//                   A pure customer — or a brand-new user with no memberships —
//                   is allowed through.
//   • 'admin'     → login succeeds ONLY if the user has at least one active
//                   staff/owner membership (OWNER, MANAGER, STAFF) in a café.
//
// The role is resolved entirely from the DB (CafeMembership). The frontend
// never supplies a role that is trusted for authorization.
// ---------------------------------------------------------------------------
router.post(
  '/login',
  [
    body('email').isEmail().withMessage('Valid email is required'),
    body('password').notEmpty().withMessage('Password is required'),
    body('scope')
      .notEmpty().withMessage('scope is required')
      .isIn(['customer', 'admin'])
      .withMessage('scope must be customer or admin'),
  ],
  validate,
  async (req, res, next) => {
    try {
      const { email, password, scope } = req.body;

      const user = await User.findOne({ email }).select('+password');
      if (!user || !(await user.comparePassword(password))) {
        throw new AppError('Invalid email or password', 401);
      }

      // ------------------------------------------------------------------
      // Role check — query CafeMembership to determine this user's highest
      // privilege across all cafés.
      // ------------------------------------------------------------------
      const staffMembership = await CafeMembership.findOne({
        user: user._id,
        role: { $in: STAFF_ROLES },
        isActive: true,
      });

      const isStaff = !!staffMembership;

      if (scope === 'customer' && isStaff) {
        // Owner/manager/staff trying to use the customer login form.
        throw new AppError(
          'This account belongs to a café owner or staff member. ' +
            'Please use the Owner / Staff login instead.',
          403
        );
      }

      if (scope === 'admin' && !isStaff) {
        // Pure customer (or new user with no café) trying to use owner login.
        throw new AppError(
          'This account does not have owner or staff access. ' +
            'Please register or use the Customer login.',
          403
        );
      }

      const token = signToken(user._id, scope);

      res.json({
        status: 'success',
        data: {
          token,
          user: user.toSafeObject(),
          scope,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/auth/me
router.get('/me', authenticate, async (req, res, next) => {
  try {
    const tokenScope = req.tokenScope;

    // Old tokens without scope embedded — force re-login
    if (!tokenScope) {
      return next(new AppError('Session expired. Please sign in again.', 401));
    }

    if (tokenScope === 'admin') {
      // Verify user still has an active staff/owner membership
      const staffMembership = await CafeMembership.findOne({
        user: req.user._id,
        role: { $in: STAFF_ROLES },
        isActive: true,
      });
      if (!staffMembership) {
        return next(
          new AppError(
            'Admin session invalid — no active staff role. Please use the Customer login.',
            403
          )
        );
      }
    } else if (tokenScope === 'customer') {
      // Verify user isn't a staff member using a customer-scoped token
      const staffMembership = await CafeMembership.findOne({
        user: req.user._id,
        role: { $in: STAFF_ROLES },
        isActive: true,
      });
      if (staffMembership) {
        return next(
          new AppError(
            'This account belongs to a café owner or staff member. Please use the Owner / Staff login.',
            403
          )
        );
      }
    }

    res.json({
      status: 'success',
      data: { user: req.user.toSafeObject() },
    });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------------
// PUT /api/auth/profile — customer updates their own gamer profile fields ONLY.
// Strictly whitelists { username, avatar, bio, favouriteGames }.
// Protected fields (xp, points, role, email, password) cannot be modified here.
// ---------------------------------------------------------------------------
router.put('/profile', authenticate, async (req, res, next) => {
  try {
    if (req.tokenScope !== 'customer') {
      throw new AppError('Customer authentication required', 403);
    }

    const { username, avatar, bio, favouriteGames } = req.body || {};
    const setFields = {};
    const unsetFields = {};

    if (username !== undefined) {
      if (username === null || String(username).trim() === '') {
        unsetFields.username = '';
        unsetFields.usernameLower = '';
      } else {
        const cleaned = String(username).trim();
        if (!/^[a-zA-Z0-9_]{3,20}$/.test(cleaned)) {
          throw new AppError(
            'Username must be 3–20 characters using only letters, numbers, and underscores',
            400
          );
        }
        const lower = cleaned.toLowerCase();
        const taken = await User.exists({
          usernameLower: lower,
          _id: { $ne: req.user._id },
        });
        if (taken) {
          throw new AppError('This gamer username is already taken', 409);
        }
        setFields.username = cleaned;
        setFields.usernameLower = lower;
      }
    }

    if (avatar !== undefined) {
      if (!VALID_AVATAR_IDS.includes(avatar)) {
        throw new AppError('Invalid avatar selection', 400);
      }
      setFields.avatar = avatar;
    }

    if (bio !== undefined) {
      const cleanedBio = String(bio ?? '').trim();
      if (cleanedBio.length > 150) {
        throw new AppError('Bio must be at most 150 characters', 400);
      }
      setFields.bio = cleanedBio;
    }

    if (favouriteGames !== undefined) {
      if (!Array.isArray(favouriteGames)) {
        throw new AppError('Favourite games must be a list', 400);
      }
      const seen = new Set();
      const cleanedGames = [];
      for (const item of favouriteGames) {
        const g = String(item ?? '').trim().slice(0, 40);
        if (!g) continue;
        const key = g.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          cleanedGames.push(g);
        }
      }
      if (cleanedGames.length > 5) {
        throw new AppError('Maximum 5 favourite games allowed', 400);
      }
      setFields.favouriteGames = cleanedGames;
    }

    const updateDoc = {};
    if (Object.keys(setFields).length > 0) updateDoc.$set = setFields;
    if (Object.keys(unsetFields).length > 0) updateDoc.$unset = unsetFields;

    if (Object.keys(updateDoc).length === 0) {
      return res.json({
        status: 'success',
        data: { user: req.user.toSafeObject() },
      });
    }

    const updated = await User.findByIdAndUpdate(req.user._id, updateDoc, {
      new: true,
      runValidators: true,
    });

    res.json({
      status: 'success',
      data: { user: updated.toSafeObject() },
    });
  } catch (err) {
    if (err.code === 11000 && (err.keyPattern?.usernameLower || err.message?.includes('usernameLower'))) {
      return next(new AppError('This gamer username is already taken', 409));
    }
    next(err);
  }
});

export default router;
