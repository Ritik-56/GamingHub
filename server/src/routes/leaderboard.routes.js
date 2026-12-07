import { Router } from 'express';
import User from '../models/User.js';
import { authenticate } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import {
  RANKS,
  XP_PER_SESSION,
  MIN_ELIGIBLE_SESSION_MINUTES,
  LEADERBOARD_MIN_XP,
  DEFAULT_AVATAR_ID,
  calculateRankInfo,
} from '../config/xp.js';

const router = Router();

function formatPublicEntry(userDoc, position, currentUserId) {
  const xp = userDoc.xp || 0;
  const { rank, level } = calculateRankInfo(xp);
  return {
    userId: userDoc._id,
    position,
    username: userDoc.username || null,
    displayName: userDoc.username || userDoc.name,
    avatar: userDoc.avatar || DEFAULT_AVATAR_ID,
    level,
    xp,
    rank,
    isCurrentUser: userDoc._id.toString() === currentUserId,
  };
}

// ---------------------------------------------------------------------------
// GET /api/leaderboard
// Global customer leaderboard with pagination, podium, and caller's own rank.
// Requires customer-scoped authentication.
// Never exposes private fields (email, phone, password).
// ---------------------------------------------------------------------------
router.get('/', authenticate, async (req, res, next) => {
  try {
    if (req.tokenScope !== 'customer') {
      throw new AppError('Customer authentication required', 403);
    }

    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const skip = (page - 1) * limit;
    const currentUserId = req.user._id.toString();

    const qualifiedFilter = { xp: { $gte: LEADERBOARD_MIN_XP } };
    const deterministicSort = { xp: -1, createdAt: 1, _id: 1 };

    // Total qualified players + current page entries (uses { xp: -1, createdAt: 1, _id: 1 } index)
    const [totalQualified, pageDocs, topThreeDocs] = await Promise.all([
      User.countDocuments(qualifiedFilter),
      User.find(qualifiedFilter)
        .select('name username avatar xp createdAt')
        .sort(deterministicSort)
        .skip(skip)
        .limit(limit)
        .lean(),
      page === 1 && limit >= 3
        ? Promise.resolve(null)
        : User.find(qualifiedFilter)
            .select('name username avatar xp createdAt')
            .sort(deterministicSort)
            .limit(3)
            .lean(),
    ]);

    const entries = pageDocs.map((u, i) =>
      formatPublicEntry(u, skip + i + 1, currentUserId)
    );

    const podiumSource = page === 1 && limit >= 3 ? pageDocs.slice(0, 3) : (topThreeDocs || []);
    const podium = podiumSource.map((u, i) =>
      formatPublicEntry(u, i + 1, currentUserId)
    );

    // Caller's own global ranking (computed with indexed count, no full scan)
    const myXp = req.user.xp || 0;
    const myRankInfo = calculateRankInfo(myXp);
    let myPosition = null;

    if (myRankInfo.isEligible) {
      const aheadCount = await User.countDocuments({
        xp: { $gte: LEADERBOARD_MIN_XP },
        $or: [
          { xp: { $gt: myXp } },
          { xp: myXp, createdAt: { $lt: req.user.createdAt } },
          { xp: myXp, createdAt: req.user.createdAt, _id: { $lt: req.user._id } },
        ],
      });
      myPosition = aheadCount + 1;
    }

    res.json({
      status: 'success',
      data: {
        podium,
        entries,
        myRanking: {
          userId: req.user._id,
          username: req.user.username || null,
          displayName: req.user.username || req.user.name,
          avatar: req.user.avatar || DEFAULT_AVATAR_ID,
          xp: myXp,
          position: myPosition,
          ...myRankInfo,
        },
        pagination: {
          page,
          limit,
          totalQualified,
          totalPages: Math.max(1, Math.ceil(totalQualified / limit)),
        },
        config: {
          ranks: RANKS,
          minLeaderboardXp: LEADERBOARD_MIN_XP,
          xpPerSession: XP_PER_SESSION,
          minSessionMinutes: MIN_ELIGIBLE_SESSION_MINUTES,
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;
