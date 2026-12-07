import crypto from 'crypto';
import Reward from '../models/Reward.js';
import CafePointBalance from '../models/CafePointBalance.js';
import PointTransaction from '../models/PointTransaction.js';
import RewardCoupon from '../models/RewardCoupon.js';
import { calculateSessionBill } from '../models/Session.js';
import { AppError } from '../middleware/errorHandler.js';

function round2(n) {
  return Math.round(n * 100) / 100;
}

export function generateCouponCode() {
  return `GH-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

/**
 * Idempotently migrates pre-existing Reward records (which already carry an
 * issuing `cafe` ObjectId) into CafePointBalance + PointTransaction.
 * Records without a valid customer or cafe are left untouched rather than
 * assigned to an incorrect cafe.
 */
export async function migrateExistingRewardBalances() {
  const unmigrated = await Reward.find({
    migratedToBalance: { $ne: true },
    customer: { $ne: null },
    cafe: { $ne: null },
  }).sort({ createdAt: 1 });

  let migratedCount = 0;
  for (const r of unmigrated) {
    const claimed = await Reward.findOneAndUpdate(
      { _id: r._id, migratedToBalance: { $ne: true } },
      { $set: { migratedToBalance: true } },
      { new: true }
    );
    if (!claimed) continue;

    const updatedBalance = await CafePointBalance.findOneAndUpdate(
      { customer: claimed.customer, cafe: claimed.cafe },
      { $inc: { balance: claimed.points, totalEarned: claimed.points } },
      { upsert: true, new: true }
    );

    await PointTransaction.findOneAndUpdate(
      { rewardAward: claimed._id },
      {
        $setOnInsert: {
          customer: claimed.customer,
          cafe: claimed.cafe,
          type: 'EARN',
          points: claimed.points,
          balanceAfter: updatedBalance.balance,
          rewardAward: claimed._id,
          session: claimed.session || null,
          payment: claimed.payment || null,
          createdBy: claimed.awardedBy || null,
          note: claimed.note || 'Migrated reward points',
          createdAt: claimed.createdAt,
        },
      },
      { upsert: true, new: true }
    );
    migratedCount += 1;
  }

  return { migratedCount };
}

/**
 * Computes authoritative backend discount and final payable amount from an
 * immutable coupon snapshot and the session's billing parameters.
 */
export function calculateSessionDiscount({ couponSnapshot, session, originalBill }) {
  const bill = Math.max(0, round2(Number(originalBill) || 0));
  if (!couponSnapshot || bill === 0) {
    return {
      originalBill: bill,
      discountAmount: 0,
      finalPayable: bill,
    };
  }

  let rawDiscount = 0;
  const { rewardType, discountValue, freeMinutes, maxDiscountAmount } = couponSnapshot;

  if (rewardType === 'PERCENTAGE_DISCOUNT') {
    const pct = Math.min(100, Math.max(0, Number(discountValue) || 0));
    rawDiscount = (bill * pct) / 100;
    if (maxDiscountAmount != null && maxDiscountAmount > 0) {
      rawDiscount = Math.min(rawDiscount, Number(maxDiscountAmount));
    }
  } else if (rewardType === 'FIXED_DISCOUNT') {
    rawDiscount = Math.max(0, Number(discountValue) || 0);
  } else if (rewardType === 'FREE_DURATION' || rewardType === 'FREE_SESSION_PASS') {
    const maxFreeMins = Math.max(0, Number(freeMinutes) || 0);
    if (session?.startedAt && session?.endedAt && maxFreeMins > 0) {
      const startedAt = new Date(session.startedAt);
      const endedAt = new Date(session.endedAt);
      const totalMs = Math.max(0, endedAt.getTime() - startedAt.getTime());
      const totalMinutes = totalMs / 60000;
      if (totalMinutes > 0) {
        const coveredMinutes = Math.min(totalMinutes, maxFreeMins);
        const fullEngineBill = calculateSessionBill(session, endedAt).totalAmount;
        if (fullEngineBill > 0 && Math.abs(fullEngineBill - bill) <= 0.05) {
          const coveredEnd = new Date(startedAt.getTime() + coveredMinutes * 60000);
          rawDiscount = calculateSessionBill(session, coveredEnd).totalAmount;
        } else {
          rawDiscount = bill * (coveredMinutes / totalMinutes);
        }
      }
    }
  }

  const discountAmount = Math.min(bill, Math.max(0, round2(rawDiscount)));
  const finalPayable = Math.max(0, round2(bill - discountAmount));

  return {
    originalBill: bill,
    discountAmount,
    finalPayable,
  };
}

/**
 * Validates a coupon code against a pending session payment without consuming it.
 */
export async function validateCouponForPayment({ code, cafeId, payment, session }) {
  if (!code || !String(code).trim()) {
    throw new AppError('Coupon code is required', 400);
  }
  if (!payment || payment.status !== 'PENDING') {
    throw new AppError('Only pending payments can accept a reward coupon', 400);
  }
  if (!session || session.status !== 'PAYMENT_PENDING') {
    throw new AppError('Coupons can only be applied to a pending gaming session', 400);
  }

  const customerId = session.customer || payment.customer;
  if (!customerId) {
    throw new AppError('Coupons can only be applied to registered customer sessions', 400);
  }

  const normalizedCode = String(code).trim().toUpperCase();
  const coupon = await RewardCoupon.findOne({ code: normalizedCode });

  if (!coupon) {
    throw new AppError('Invalid coupon code', 404);
  }
  if (coupon.cafe.toString() !== cafeId.toString()) {
    throw new AppError('This coupon belongs to a different café', 403);
  }
  if (coupon.customer.toString() !== customerId.toString()) {
    throw new AppError('This coupon belongs to a different customer', 403);
  }
  if (coupon.status === 'USED') {
    throw new AppError('This coupon has already been used', 409);
  }

  const now = new Date();
  if (coupon.status === 'EXPIRED' || new Date(coupon.expiresAt) <= now) {
    if (coupon.status === 'AVAILABLE') {
      await RewardCoupon.findByIdAndUpdate(coupon._id, { status: 'EXPIRED' });
    }
    throw new AppError('This coupon has expired and can no longer be used', 400);
  }
  if (coupon.status !== 'AVAILABLE') {
    throw new AppError('This coupon is not available for use', 400);
  }

  const originalBill = payment.originalAmount ?? session.originalBill ?? session.finalAmount ?? payment.amount;
  const breakdown = calculateSessionDiscount({
    couponSnapshot: coupon.snapshot,
    session,
    originalBill,
  });

  return {
    coupon,
    customerId,
    ...breakdown,
    isFreeSession: breakdown.finalPayable === 0,
  };
}
