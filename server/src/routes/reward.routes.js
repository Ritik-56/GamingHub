import { Router } from 'express';
import { body, validationResult } from 'express-validator';
import Reward from '../models/Reward.js';
import Payment from '../models/Payment.js';
import Session from '../models/Session.js';
import Cafe from '../models/Cafe.js';
import CafeReward, { REWARD_TYPES } from '../models/CafeReward.js';
import CafePointBalance from '../models/CafePointBalance.js';
import RewardCoupon from '../models/RewardCoupon.js';
import PointTransaction from '../models/PointTransaction.js';
import User from '../models/User.js';
import { authenticate } from '../middleware/auth.js';
import { requireCafeRole } from '../middleware/cafeAuth.js';
import { AppError } from '../middleware/errorHandler.js';
import { LEADERBOARD_MIN_XP, calculateRankInfo } from '../config/xp.js';
import { generateCouponCode, migrateExistingRewardBalances } from '../services/rewardService.js';

const router = Router({ mergeParams: true });

const validate = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    const messages = errors.array().map((e) => e.msg).join(', ');
    return next(new AppError(messages, 400));
  }
  next();
};

function validateRewardFields(payload) {
  const { rewardType, discountValue, freeMinutes, maxDiscountAmount, pointsRequired, expiryDays, redemptionLimit } = payload;

  if (!REWARD_TYPES.includes(rewardType)) {
    throw new AppError('Invalid reward type', 400);
  }
  if (!pointsRequired || Number(pointsRequired) < 1) {
    throw new AppError('Points required must be at least 1', 400);
  }
  if (expiryDays != null && (Number(expiryDays) < 1 || Number(expiryDays) > 365)) {
    throw new AppError('Expiry period must be between 1 and 365 days', 400);
  }
  if (redemptionLimit != null && redemptionLimit !== '' && Number(redemptionLimit) < 1) {
    throw new AppError('Redemption limit must be at least 1', 400);
  }
  if (maxDiscountAmount != null && maxDiscountAmount !== '' && Number(maxDiscountAmount) < 0) {
    throw new AppError('Maximum discount amount cannot be negative', 400);
  }

  if (rewardType === 'PERCENTAGE_DISCOUNT') {
    const pct = Number(discountValue);
    if (!pct || pct <= 0 || pct > 100) {
      throw new AppError('Percentage discount must be between 1 and 100', 400);
    }
  } else if (rewardType === 'FIXED_DISCOUNT') {
    const amt = Number(discountValue);
    if (!amt || amt <= 0) {
      throw new AppError('Fixed discount amount must be greater than 0', 400);
    }
  } else if (rewardType === 'FREE_DURATION' || rewardType === 'FREE_SESSION_PASS') {
    const mins = Number(freeMinutes);
    if (!mins || mins < 1) {
      throw new AppError('Free gaming duration (in minutes) must be at least 1', 400);
    }
  }
}

function buildRewardFields(bodyData) {
  const rewardType = bodyData.rewardType;
  const isDiscount = rewardType === 'PERCENTAGE_DISCOUNT' || rewardType === 'FIXED_DISCOUNT';
  const isFreeTime = rewardType === 'FREE_DURATION' || rewardType === 'FREE_SESSION_PASS';

  return {
    title: String(bodyData.title).trim(),
    description: bodyData.description ? String(bodyData.description).trim() : '',
    rewardType,
    pointsRequired: parseInt(bodyData.pointsRequired, 10),
    discountValue: isDiscount ? Number(bodyData.discountValue) : null,
    freeMinutes: isFreeTime ? parseInt(bodyData.freeMinutes, 10) : null,
    maxDiscountAmount:
      rewardType === 'PERCENTAGE_DISCOUNT' &&
      bodyData.maxDiscountAmount != null &&
      bodyData.maxDiscountAmount !== ''
        ? Number(bodyData.maxDiscountAmount)
        : null,
    expiryDays: bodyData.expiryDays ? parseInt(bodyData.expiryDays, 10) : 30,
    redemptionLimit:
      bodyData.redemptionLimit != null && bodyData.redemptionLimit !== ''
        ? parseInt(bodyData.redemptionLimit, 10)
        : null,
    isActive: bodyData.isActive !== undefined ? Boolean(bodyData.isActive) : true,
  };
}

// ===========================================================================
// ADMIN / CAFÉ-SCOPED ROUTES (/api/cafes/:cafeId/rewards/...)
// ===========================================================================

// POST /api/cafes/:cafeId/rewards/award — Staff/owner awards points for settled session
router.post(
  '/award',
  authenticate,
  requireCafeRole('OWNER', 'MANAGER', 'STAFF'),
  [
    body('paymentId').isMongoId().withMessage('Valid payment ID is required'),
    body('points').isInt({ min: 1 }).withMessage('Points must be a positive integer'),
  ],
  validate,
  async (req, res, next) => {
    try {
      const { cafeId } = req.params;
      const { paymentId, points, note } = req.body;

      const payment = await Payment.findOne({
        _id: paymentId,
        cafe: cafeId,
        status: 'PAID',
      });

      if (!payment) {
        throw new AppError('Payment not found, not yet paid, or not in this café', 404);
      }
      if (!payment.customer) {
        throw new AppError(
          'No registered customer linked to this payment. Points can only be awarded to registered customers.',
          400
        );
      }
      if (!payment.session) {
        throw new AppError('Points can only be awarded for session-based payments', 400);
      }

      const session = await Session.findById(payment.session);
      if (!session || session.status !== 'COMPLETED') {
        throw new AppError('Session must be completed before awarding points', 400);
      }

      const existing = await Reward.findOne({ session: payment.session });
      if (existing) {
        throw new AppError(
          `Points already awarded for this session (${existing.points} pts on ${new Date(existing.createdAt).toLocaleDateString('en-IN')})`,
          409
        );
      }

      const pts = parseInt(points, 10);
      const reward = await Reward.create({
        customer: payment.customer,
        cafe: cafeId,
        session: payment.session,
        payment: payment._id,
        points: pts,
        awardedBy: req.user._id,
        note: note?.trim() || null,
        migratedToBalance: true,
      });

      // Atomically credit café-specific balance
      const updatedBalance = await CafePointBalance.findOneAndUpdate(
        { customer: payment.customer, cafe: cafeId },
        { $inc: { balance: pts, totalEarned: pts } },
        { upsert: true, new: true }
      );

      await PointTransaction.create({
        customer: payment.customer,
        cafe: cafeId,
        type: 'EARN',
        points: pts,
        balanceAfter: updatedBalance.balance,
        rewardAward: reward._id,
        session: payment.session,
        payment: payment._id,
        createdBy: req.user._id,
        note: note?.trim() || 'Session reward points',
      });

      res.status(201).json({
        status: 'success',
        data: { reward, cafeBalance: updatedBalance.balance },
      });
    } catch (err) {
      if (err.code === 11000) {
        return next(new AppError('Points have already been awarded for this session', 409));
      }
      next(err);
    }
  }
);

// GET /api/cafes/:cafeId/rewards — list point awards for a café (staff+)
router.get(
  '/',
  authenticate,
  requireCafeRole('OWNER', 'MANAGER', 'STAFF'),
  async (req, res, next) => {
    try {
      const rewards = await Reward.find({ cafe: req.params.cafeId })
        .populate('customer', 'name email phone')
        .populate('session', 'startedAt endedAt')
        .populate('awardedBy', 'name')
        .sort({ createdAt: -1 })
        .limit(200);

      res.json({ status: 'success', data: { rewards } });
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/cafes/:cafeId/rewards/catalog — list all rewards configured for this café
router.get(
  '/catalog',
  authenticate,
  requireCafeRole('OWNER', 'MANAGER', 'STAFF'),
  async (req, res, next) => {
    try {
      const rewards = await CafeReward.find({ cafe: req.params.cafeId })
        .sort({ isActive: -1, pointsRequired: 1, createdAt: -1 });

      res.json({ status: 'success', data: { rewards } });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/cafes/:cafeId/rewards/catalog — owner/manager creates a reward
router.post(
  '/catalog',
  authenticate,
  requireCafeRole('OWNER', 'MANAGER'),
  [
    body('title').trim().notEmpty().withMessage('Reward title is required'),
    body('rewardType').isIn(REWARD_TYPES).withMessage('Invalid reward type'),
    body('pointsRequired').isInt({ min: 1 }).withMessage('Points required must be at least 1'),
  ],
  validate,
  async (req, res, next) => {
    try {
      validateRewardFields(req.body);
      const fields = buildRewardFields(req.body);

      const reward = await CafeReward.create({
        ...fields,
        cafe: req.params.cafeId,
        createdBy: req.user._id,
        updatedBy: req.user._id,
      });

      res.status(201).json({ status: 'success', data: { reward } });
    } catch (err) {
      next(err);
    }
  }
);

// PUT /api/cafes/:cafeId/rewards/catalog/:rewardId — owner/manager edits a reward
router.put(
  '/catalog/:rewardId',
  authenticate,
  requireCafeRole('OWNER', 'MANAGER'),
  [
    body('title').trim().notEmpty().withMessage('Reward title is required'),
    body('rewardType').isIn(REWARD_TYPES).withMessage('Invalid reward type'),
    body('pointsRequired').isInt({ min: 1 }).withMessage('Points required must be at least 1'),
  ],
  validate,
  async (req, res, next) => {
    try {
      validateRewardFields(req.body);
      const fields = buildRewardFields(req.body);

      const reward = await CafeReward.findOneAndUpdate(
        { _id: req.params.rewardId, cafe: req.params.cafeId },
        { ...fields, updatedBy: req.user._id },
        { new: true, runValidators: true }
      );

      if (!reward) {
        throw new AppError('Reward not found in this café', 404);
      }

      res.json({ status: 'success', data: { reward } });
    } catch (err) {
      next(err);
    }
  }
);

// PATCH /api/cafes/:cafeId/rewards/catalog/:rewardId/toggle — enable/disable reward
router.patch(
  '/catalog/:rewardId/toggle',
  authenticate,
  requireCafeRole('OWNER', 'MANAGER'),
  async (req, res, next) => {
    try {
      const reward = await CafeReward.findOne({
        _id: req.params.rewardId,
        cafe: req.params.cafeId,
      });
      if (!reward) {
        throw new AppError('Reward not found in this café', 404);
      }

      reward.isActive = !reward.isActive;
      reward.updatedBy = req.user._id;
      await reward.save();

      res.json({ status: 'success', data: { reward } });
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/cafes/:cafeId/rewards/redemptions — coupon redemption history for this café
router.get(
  '/redemptions',
  authenticate,
  requireCafeRole('OWNER', 'MANAGER', 'STAFF'),
  async (req, res, next) => {
    try {
      const now = new Date();
      const coupons = await RewardCoupon.find({ cafe: req.params.cafeId })
        .populate('customer', 'name phone')
        .populate('usedSession', 'startedAt endedAt originalBill discountAmount finalAmount')
        .sort({ redeemedAt: -1 })
        .limit(200)
        .lean();

      const redemptions = coupons.map((c) => ({
        ...c,
        effectiveStatus:
          c.status === 'AVAILABLE' && new Date(c.expiresAt) <= now ? 'EXPIRED' : c.status,
      }));

      res.json({ status: 'success', data: { redemptions } });
    } catch (err) {
      next(err);
    }
  }
);

// ===========================================================================
// CUSTOMER-SCOPED ROUTES (/api/rewards/...)
// ===========================================================================

// GET /api/rewards/my — customer's own reward awards + café balances
router.get('/my', authenticate, async (req, res, next) => {
  try {
    if (req.tokenScope !== 'customer') {
      throw new AppError('Customer authentication required', 403);
    }

    await migrateExistingRewardBalances();

    const customerId = req.user._id;
    const [rewards, balances] = await Promise.all([
      Reward.find({ customer: customerId })
        .populate('cafe', 'name slug')
        .populate('session', 'startedAt endedAt controllersRequested finalAmount')
        .sort({ createdAt: -1 }),
      CafePointBalance.find({ customer: customerId })
        .populate('cafe', 'name slug')
        .sort({ balance: -1 }),
    ]);

    const totalPoints = balances.reduce((sum, b) => sum + (b.balance || 0), 0);

    res.json({
      status: 'success',
      data: { rewards, balances, totalPoints },
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/rewards/store — Reward Store: café balances + active rewards catalog
router.get('/store', authenticate, async (req, res, next) => {
  try {
    if (req.tokenScope !== 'customer') {
      throw new AppError('Customer authentication required', 403);
    }

    await migrateExistingRewardBalances();

    const customerId = req.user._id;
    const requestedCafeId = req.query.cafeId || null;

    const [balances, allActiveRewards, activeCafes] = await Promise.all([
      CafePointBalance.find({ customer: customerId })
        .populate('cafe', 'name slug address currency')
        .sort({ balance: -1 })
        .lean(),
      CafeReward.find({ isActive: true })
        .populate('cafe', 'name slug address currency isActive')
        .sort({ pointsRequired: 1, createdAt: -1 })
        .lean(),
      Cafe.find({ isActive: true }).select('name slug address currency').sort({ name: 1 }).lean(),
    ]);

    const balanceMap = new Map();
    balances.forEach((b) => {
      if (b.cafe?._id) {
        balanceMap.set(b.cafe._id.toString(), b.balance || 0);
      }
    });

    const totalPointsAcrossCafes = balances.reduce((sum, b) => sum + (b.balance || 0), 0);

    // Filter rewards from inactive cafés or invalid café refs
    const validRewards = allActiveRewards.filter((r) => r.cafe && r.cafe.isActive !== false);

    // Build café list for selector: include active cafés that have rewards OR where customer has a balance
    const cafeIdsWithRewards = new Set(validRewards.map((r) => r.cafe._id.toString()));
    const cafes = activeCafes
      .filter((c) => cafeIdsWithRewards.has(c._id.toString()) || balanceMap.has(c._id.toString()))
      .map((c) => ({
        ...c,
        balance: balanceMap.get(c._id.toString()) || 0,
      }));

    const selectedCafeId =
      requestedCafeId && requestedCafeId !== 'ALL'
        ? requestedCafeId
        : cafes[0]?._id?.toString() || null;

    const filteredRewards = selectedCafeId
      ? validRewards.filter((r) => r.cafe._id.toString() === selectedCafeId)
      : validRewards;

    const enrichedRewards = filteredRewards.map((r) => {
      const cafeBalance = balanceMap.get(r.cafe._id.toString()) || 0;
      const limitReached = r.redemptionLimit != null && r.redeemedCount >= r.redemptionLimit;
      return {
        ...r,
        cafeBalance,
        canAfford: cafeBalance >= r.pointsRequired,
        limitReached,
      };
    });

    res.json({
      status: 'success',
      data: {
        totalPointsAcrossCafes,
        balances,
        cafes,
        selectedCafeId,
        rewards: enrichedRewards,
      },
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/rewards/redeem — Customer atomically redeems a café reward into a single-use coupon
router.post(
  '/redeem',
  authenticate,
  [
    body('rewardId').isMongoId().withMessage('Valid reward ID is required'),
    body('cafeId').isMongoId().withMessage('Valid café ID is required'),
    body('idempotencyKey').optional().isString().trim().isLength({ max: 100 }),
  ],
  validate,
  async (req, res, next) => {
    let claimedLimit = false;
    let deductedBalance = false;
    let rewardDoc = null;

    try {
      if (req.tokenScope !== 'customer') {
        throw new AppError('Customer authentication required', 403);
      }

      await migrateExistingRewardBalances();

      const customerId = req.user._id;
      const { rewardId, cafeId, idempotencyKey } = req.body;

      // 1. Idempotency check — prevent duplicate coupon generation on repeated clicks/retries
      if (idempotencyKey) {
        const existingCoupon = await RewardCoupon.findOne({
          customer: customerId,
          idempotencyKey,
        }).populate('cafe', 'name slug');
        if (existingCoupon) {
          const balDoc = await CafePointBalance.findOne({ customer: customerId, cafe: existingCoupon.cafe._id });
          return res.json({
            status: 'success',
            data: {
              coupon: existingCoupon,
              newBalance: balDoc?.balance || 0,
            },
          });
        }
      }

      // 2. Atomically validate reward & increment redeemedCount if within optional redemptionLimit
      rewardDoc = await CafeReward.findOneAndUpdate(
        {
          _id: rewardId,
          cafe: cafeId,
          isActive: true,
          $or: [
            { redemptionLimit: null },
            { $expr: { $lt: ['$redeemedCount', '$redemptionLimit'] } },
          ],
        },
        { $inc: { redeemedCount: 1 } },
        { new: true }
      );

      if (!rewardDoc) {
        const exists = await CafeReward.findOne({ _id: rewardId, cafe: cafeId });
        if (!exists) throw new AppError('Reward not found at this café', 404);
        if (!exists.isActive) throw new AppError('This reward is currently unavailable', 400);
        throw new AppError('Redemption limit has been reached for this reward', 409);
      }
      claimedLimit = true;

      // 3. Atomically deduct café-specific points only if balance >= pointsRequired
      const updatedBalance = await CafePointBalance.findOneAndUpdate(
        {
          customer: customerId,
          cafe: cafeId,
          balance: { $gte: rewardDoc.pointsRequired },
        },
        {
          $inc: {
            balance: -rewardDoc.pointsRequired,
            totalRedeemed: rewardDoc.pointsRequired,
          },
        },
        { new: true }
      );

      if (!updatedBalance) {
        await CafeReward.findByIdAndUpdate(rewardDoc._id, { $inc: { redeemedCount: -1 } });
        claimedLimit = false;
        throw new AppError('Insufficient reward points at this café', 400);
      }
      deductedBalance = true;

      // 4. Create immutable coupon snapshot with unpredictable code
      const now = new Date();
      const expiresAt = new Date(now.getTime() + rewardDoc.expiryDays * 24 * 60 * 60 * 1000);
      const snapshot = {
        title: rewardDoc.title,
        description: rewardDoc.description || '',
        rewardType: rewardDoc.rewardType,
        pointsSpent: rewardDoc.pointsRequired,
        discountValue: rewardDoc.discountValue,
        freeMinutes: rewardDoc.freeMinutes,
        maxDiscountAmount: rewardDoc.maxDiscountAmount,
      };

      let coupon = null;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          coupon = await RewardCoupon.create({
            code: generateCouponCode(),
            customer: customerId,
            cafe: cafeId,
            reward: rewardDoc._id,
            idempotencyKey: idempotencyKey || null,
            snapshot,
            status: 'AVAILABLE',
            redeemedAt: now,
            expiresAt,
          });
          break;
        } catch (err) {
          if (err.code === 11000 && idempotencyKey && err.keyPattern?.idempotencyKey) {
            // Concurrent duplicate request with same idempotencyKey: rollback deduction and return existing
            await CafePointBalance.findOneAndUpdate(
              { customer: customerId, cafe: cafeId },
              { $inc: { balance: rewardDoc.pointsRequired, totalRedeemed: -rewardDoc.pointsRequired } }
            );
            await CafeReward.findByIdAndUpdate(rewardDoc._id, { $inc: { redeemedCount: -1 } });
            const existing = await RewardCoupon.findOne({ customer: customerId, idempotencyKey }).populate('cafe', 'name slug');
            const currentBal = await CafePointBalance.findOne({ customer: customerId, cafe: cafeId });
            return res.json({
              status: 'success',
              data: { coupon: existing, newBalance: currentBal?.balance || 0 },
            });
          }
          if (err.code === 11000 && err.keyPattern?.code && attempt < 2) {
            continue;
          }
          throw err;
        }
      }

      await PointTransaction.create({
        customer: customerId,
        cafe: cafeId,
        type: 'REDEEM',
        points: -rewardDoc.pointsRequired,
        balanceAfter: updatedBalance.balance,
        cafeReward: rewardDoc._id,
        coupon: coupon._id,
        createdBy: customerId,
        note: `Redeemed: ${rewardDoc.title}`,
      });

      const populatedCoupon = await RewardCoupon.findById(coupon._id).populate('cafe', 'name slug');

      res.status(201).json({
        status: 'success',
        data: {
          coupon: populatedCoupon,
          newBalance: updatedBalance.balance,
        },
      });
    } catch (err) {
      if (deductedBalance && rewardDoc) {
        await CafePointBalance.findOneAndUpdate(
          { customer: req.user._id, cafe: req.body.cafeId },
          { $inc: { balance: rewardDoc.pointsRequired, totalRedeemed: -rewardDoc.pointsRequired } }
        ).catch(() => {});
      }
      if (claimedLimit && rewardDoc) {
        await CafeReward.findByIdAndUpdate(rewardDoc._id, { $inc: { redeemedCount: -1 } }).catch(() => {});
      }
      next(err);
    }
  }
);

// GET /api/rewards/coupons — My Rewards (customer's redeemed coupons)
router.get('/coupons', authenticate, async (req, res, next) => {
  try {
    if (req.tokenScope !== 'customer') {
      throw new AppError('Customer authentication required', 403);
    }

    const now = new Date();
    const rawCoupons = await RewardCoupon.find({ customer: req.user._id })
      .populate('cafe', 'name slug')
      .sort({ redeemedAt: -1 })
      .lean();

    const coupons = rawCoupons.map((c) => ({
      ...c,
      effectiveStatus:
        c.status === 'AVAILABLE' && new Date(c.expiresAt) <= now ? 'EXPIRED' : c.status,
    }));

    res.json({ status: 'success', data: { coupons } });
  } catch (err) {
    next(err);
  }
});

// GET /api/rewards/dashboard — customer's full dashboard stats + café balances + history
router.get('/dashboard', authenticate, async (req, res, next) => {
  try {
    if (req.tokenScope !== 'customer') {
      throw new AppError('Customer authentication required', 403);
    }

    await migrateExistingRewardBalances();

    const customerId = req.user._id;

    const [sessions, payments, rewards, balances] = await Promise.all([
      Session.find({
        customer: customerId,
        status: 'COMPLETED',
      })
        .populate('cafe', 'name slug')
        .populate('station', 'name type')
        .sort({ endedAt: -1 }),
      Payment.find({
        customer: customerId,
        status: 'PAID',
      })
        .populate('cafe', 'name slug')
        .populate('session', 'startedAt endedAt controllersRequested originalBill discountAmount appliedRewardTitle settlementType')
        .sort({ paidAt: -1 }),
      Reward.find({ customer: customerId })
        .populate('cafe', 'name slug')
        .sort({ createdAt: -1 }),
      CafePointBalance.find({ customer: customerId })
        .populate('cafe', 'name slug')
        .sort({ balance: -1 })
        .lean(),
    ]);

    const totalPoints = balances.reduce((sum, b) => sum + (b.balance || 0), 0);

    let totalMinutes = 0;
    const visitedCafeIds = new Set();
    sessions.forEach((s) => {
      if (s.cafe?._id) visitedCafeIds.add(s.cafe._id.toString());
      if (s.startedAt && s.endedAt) {
        totalMinutes += Math.floor((new Date(s.endedAt) - new Date(s.startedAt)) / 60000);
      }
    });
    payments.forEach((p) => {
      if (p.cafe?._id) visitedCafeIds.add(p.cafe._id.toString());
    });

    const rewardBySession = {};
    rewards.forEach((r) => {
      if (r.session) rewardBySession[r.session.toString()] = r.points;
    });

    const rewardByPayment = {};
    rewards.forEach((r) => {
      if (r.payment) rewardByPayment[r.payment.toString()] = r.points;
    });

    const history = payments.map((p) => {
      const sess = p.session;
      const pointsEarned =
        (sess && rewardBySession[sess._id?.toString()]) ||
        rewardByPayment[p._id.toString()] ||
        0;

      const durationMinutes =
        sess?.startedAt && sess?.endedAt
          ? Math.floor((new Date(sess.endedAt) - new Date(sess.startedAt)) / 60000)
          : null;

      return {
        paymentId: p._id,
        cafe: p.cafe,
        date: p.paidAt || p.createdAt,
        durationMinutes,
        controllers: sess?.controllersRequested || null,
        originalAmount: p.originalAmount ?? sess?.originalBill ?? p.amount,
        discountAmount: p.discountAmount || 0,
        appliedRewardTitle: p.appliedRewardTitle || sess?.appliedRewardTitle || null,
        settlementType: p.settlementType || 'MONETARY',
        amountPaid: p.amount,
        pointsEarned,
        sessionId: sess?._id || null,
      };
    });

    const xp = req.user.xp || 0;
    const rankInfo = calculateRankInfo(xp);
    let globalRank = null;
    if (xp >= LEADERBOARD_MIN_XP) {
      const aheadCount = await User.countDocuments({
        xp: { $gte: LEADERBOARD_MIN_XP },
        $or: [
          { xp: { $gt: xp } },
          { xp, createdAt: { $lt: req.user.createdAt } },
          { xp, createdAt: req.user.createdAt, _id: { $lt: req.user._id } },
        ],
      });
      globalRank = aheadCount + 1;
    }

    res.json({
      status: 'success',
      data: {
        stats: {
          totalSessions: sessions.length,
          totalMinutes,
          cafesVisited: visitedCafeIds.size,
          totalPoints,
          totalSpent: payments.reduce((s, p) => s + p.amount, 0),
          xp,
          rankInfo,
          globalRank,
        },
        profile: req.user.toSafeObject(),
        balances,
        history,
        rewards,
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;
