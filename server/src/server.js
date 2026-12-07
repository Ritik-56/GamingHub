import mongoose from 'mongoose';
import app from './app.js';
import config from './config/index.js';
import User from './models/User.js';
import { migrateExistingRewardBalances } from './services/rewardService.js';

async function start() {
  try {
    await mongoose.connect(config.mongoUri);
    console.log('Connected to MongoDB');

    // Backfill existing users created before global XP was added so all start at 0 XP in Atlas
    await User.updateMany({ xp: { $exists: false } }, { $set: { xp: 0 } });
    // Idempotently migrate existing café-scoped Reward awards into CafePointBalance
    await migrateExistingRewardBalances();

    app.listen(config.port, () => {
      console.log(`Server running on port ${config.port} [${config.nodeEnv}]`);
    });
  } catch (err) {
    console.error('Failed to start server:', err.message);
    process.exit(1);
  }
}

// Graceful shutdown
process.on('SIGTERM', async () => {
  console.log('SIGTERM received, shutting down...');
  await mongoose.disconnect();
  process.exit(0);
});

start();
