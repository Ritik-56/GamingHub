import mongoose from 'mongoose';
import { REWARD_TYPES } from './CafeReward.js';

export const COUPON_STATUSES = ['AVAILABLE', 'USED', 'EXPIRED'];

const rewardCouponSchema = new mongoose.Schema(
  {
    code: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
    },
    customer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    cafe: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Cafe',
      required: true,
    },
    reward: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CafeReward',
      required: true,
    },
    idempotencyKey: {
      type: String,
      default: null,
    },
    // Immutable snapshot of reward conditions at redemption time
    snapshot: {
      title: { type: String, required: true },
      description: { type: String, default: '' },
      rewardType: { type: String, enum: REWARD_TYPES, required: true },
      pointsSpent: { type: Number, required: true, min: 1 },
      discountValue: { type: Number, default: null },
      freeMinutes: { type: Number, default: null },
      maxDiscountAmount: { type: Number, default: null },
    },
    status: {
      type: String,
      enum: COUPON_STATUSES,
      default: 'AVAILABLE',
    },
    redeemedAt: {
      type: Date,
      default: Date.now,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    usedAt: {
      type: Date,
      default: null,
    },
    usedSession: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Session',
      default: null,
    },
    usedPayment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Payment',
      default: null,
    },
    discountAppliedAmount: {
      type: Number,
      default: null,
      min: 0,
    },
    redeemedByStaff: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  { timestamps: true }
);

rewardCouponSchema.index({ customer: 1, cafe: 1, status: 1 });
rewardCouponSchema.index({ customer: 1, redeemedAt: -1 });
rewardCouponSchema.index({ cafe: 1, redeemedAt: -1 });
rewardCouponSchema.index({ customer: 1, idempotencyKey: 1 }, { unique: true, sparse: true });

const RewardCoupon = mongoose.model('RewardCoupon', rewardCouponSchema);
export default RewardCoupon;
