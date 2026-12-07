import mongoose from 'mongoose';

const pointTransactionSchema = new mongoose.Schema(
  {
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
    type: {
      type: String,
      enum: ['EARN', 'REDEEM'],
      required: true,
    },
    // Positive for EARN, negative for REDEEM
    points: {
      type: Number,
      required: true,
    },
    balanceAfter: {
      type: Number,
      required: true,
      min: 0,
    },
    rewardAward: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Reward',
      default: null,
    },
    cafeReward: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CafeReward',
      default: null,
    },
    coupon: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'RewardCoupon',
      default: null,
    },
    session: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Session',
      default: null,
    },
    payment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Payment',
      default: null,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    note: {
      type: String,
      trim: true,
      default: null,
    },
  },
  { timestamps: true }
);

pointTransactionSchema.index({ customer: 1, cafe: 1, createdAt: -1 });
pointTransactionSchema.index({ cafe: 1, createdAt: -1 });
pointTransactionSchema.index({ rewardAward: 1 }, { unique: true, sparse: true });

const PointTransaction = mongoose.model('PointTransaction', pointTransactionSchema);
export default PointTransaction;
