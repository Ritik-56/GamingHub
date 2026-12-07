import mongoose from 'mongoose';

export const REWARD_TYPES = [
  'PERCENTAGE_DISCOUNT',
  'FIXED_DISCOUNT',
  'FREE_DURATION',
  'FREE_SESSION_PASS',
];

const cafeRewardSchema = new mongoose.Schema(
  {
    cafe: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Cafe',
      required: true,
    },
    title: {
      type: String,
      required: [true, 'Reward title is required'],
      trim: true,
      maxlength: 100,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 400,
      default: '',
    },
    rewardType: {
      type: String,
      enum: REWARD_TYPES,
      required: true,
    },
    pointsRequired: {
      type: Number,
      required: true,
      min: 1,
    },
    // Percentage (1-100) for PERCENTAGE_DISCOUNT, or ₹ amount for FIXED_DISCOUNT
    discountValue: {
      type: Number,
      default: null,
      min: 0,
    },
    // Duration in minutes for FREE_DURATION or max duration for FREE_SESSION_PASS
    freeMinutes: {
      type: Number,
      default: null,
      min: 0,
    },
    // Optional cap in ₹ (mainly for PERCENTAGE_DISCOUNT)
    maxDiscountAmount: {
      type: Number,
      default: null,
      min: 0,
    },
    // Expiry period in days after customer redeems the reward
    expiryDays: {
      type: Number,
      required: true,
      default: 30,
      min: 1,
      max: 365,
    },
    // Optional total redemption cap across all customers at this café
    redemptionLimit: {
      type: Number,
      default: null,
      min: 1,
    },
    redeemedCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  { timestamps: true }
);

cafeRewardSchema.index({ cafe: 1, isActive: 1, pointsRequired: 1 });
cafeRewardSchema.index({ cafe: 1, createdAt: -1 });

const CafeReward = mongoose.model('CafeReward', cafeRewardSchema);
export default CafeReward;
