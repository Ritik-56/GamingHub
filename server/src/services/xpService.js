import Session from '../models/Session.js';
import User from '../models/User.js';
import CafeMembership from '../models/CafeMembership.js';
import {
  XP_PER_SESSION,
  MIN_ELIGIBLE_SESSION_MS,
  XP_ACTIVATION_CUTOFF,
} from '../config/xp.js';

const STAFF_ROLES = ['OWNER', 'MANAGER', 'STAFF'];

/**
 * Atomically awards global XP to a registered customer for an eligible
 * completed & settled gaming session.
 *
 * Guarantees:
 * - Only settled (PAID) & COMPLETED sessions qualify
 * - Minimum 30-minute session duration
 * - Excludes historical sessions prior to XP_ACTIVATION_CUTOFF
 * - Excludes owner/manager/staff accounts from customer XP
 * - Atomic findOneAndUpdate on Session prevents duplicate awards even under
 *   concurrent or repeated settlement requests
 */
export async function awardXpForSettledSession({ session, payment }) {
  if (!session || !payment) {
    return { awarded: false, reason: 'missing_records' };
  }

  if (payment.status !== 'PAID' || session.status !== 'COMPLETED') {
    return { awarded: false, reason: 'not_settled' };
  }

  if (!session.customer) {
    return { awarded: false, reason: 'no_registered_customer' };
  }

  if (!session.startedAt || !session.endedAt) {
    return { awarded: false, reason: 'missing_timestamps' };
  }

  const startedAt = new Date(session.startedAt);
  const endedAt = new Date(session.endedAt);
  const createdAt = session.createdAt ? new Date(session.createdAt) : startedAt;

  if (createdAt < XP_ACTIVATION_CUTOFF || startedAt < XP_ACTIVATION_CUTOFF) {
    return { awarded: false, reason: 'historical_session' };
  }

  const durationMs = endedAt.getTime() - startedAt.getTime();
  if (durationMs < MIN_ELIGIBLE_SESSION_MS) {
    return { awarded: false, reason: 'duration_below_minimum' };
  }

  // Ensure staff/owner accounts never receive customer leaderboard XP
  const isStaff = await CafeMembership.exists({
    user: session.customer,
    role: { $in: STAFF_ROLES },
    isActive: true,
  });
  if (isStaff) {
    return { awarded: false, reason: 'staff_excluded' };
  }

  // Atomic claim on the Session document — guarantees exactly-once award
  const now = new Date();
  const claimedSession = await Session.findOneAndUpdate(
    {
      _id: session._id,
      status: 'COMPLETED',
      customer: { $ne: null },
      xpAwarded: { $ne: true },
      createdAt: { $gte: XP_ACTIVATION_CUTOFF },
      startedAt: { $ne: null, $gte: XP_ACTIVATION_CUTOFF },
      endedAt: { $ne: null },
      $expr: {
        $gte: [{ $subtract: ['$endedAt', '$startedAt'] }, MIN_ELIGIBLE_SESSION_MS],
      },
    },
    {
      $set: {
        xpAwarded: true,
        xpAwardedAmount: XP_PER_SESSION,
        xpAwardedAt: now,
      },
    },
    { new: true }
  );

  if (!claimedSession) {
    return { awarded: false, reason: 'already_awarded_or_ineligible' };
  }

  const updatedUser = await User.findByIdAndUpdate(
    claimedSession.customer,
    { $inc: { xp: XP_PER_SESSION } },
    { new: true, select: '_id xp' }
  );

  if (!updatedUser) {
    // Roll back claim if user record no longer exists
    await Session.findByIdAndUpdate(claimedSession._id, {
      $set: { xpAwarded: false, xpAwardedAmount: 0, xpAwardedAt: null },
    });
    return { awarded: false, reason: 'customer_not_found' };
  }

  return {
    awarded: true,
    amount: XP_PER_SESSION,
    newTotalXp: updatedUser.xp,
  };
}
