import mongoose from 'mongoose';

const cafePointBalanceSchema = new mongoose.Schema(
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
    balance: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalEarned: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalRedeemed: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  { timestamps: true }
);

cafePointBalanceSchema.index({ customer: 1, cafe: 1 }, { unique: true });
cafePointBalanceSchema.index({ cafe: 1, balance: -1 });

const CafePointBalance = mongoose.model('CafePointBalance', cafePointBalanceSchema);
export default CafePointBalance;
