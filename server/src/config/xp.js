/**
 * Centralised XP, Level, Avatar & Rank configuration.
 * All XP rewards, level formula, eligibility thresholds, historical cutoff,
 * valid gaming avatars, and rank tiers live here as the single source of truth.
 */

export const XP_PER_SESSION = 100;
export const MIN_ELIGIBLE_SESSION_MINUTES = 30;
export const MIN_ELIGIBLE_SESSION_MS = MIN_ELIGIBLE_SESSION_MINUTES * 60 * 1000;
export const LEADERBOARD_MIN_XP = 1000;

/**
 * Reliable activation cutoff: sessions created or started before this timestamp
 * are treated as historical and will never award XP.
 */
export const XP_ACTIVATION_CUTOFF = new Date(
  process.env.XP_ACTIVATION_DATE || '2026-12-06T19:00:00.000Z'
);

export const RANKS = [
  { name: 'Bronze', minXp: 0 },
  { name: 'Silver', minXp: 1000 },
  { name: 'Gold', minXp: 3000 },
  { name: 'Platinum', minXp: 7500 },
  { name: 'Diamond', minXp: 15000 },
  { name: 'Legend', minXp: 30000 },
];

export const DEFAULT_AVATAR_ID = 'cyber_knight';

export const VALID_AVATAR_IDS = [
  'cyber_knight',
  'neon_samurai',
  'phantom_sniper',
  'arcade_bot',
  'flame_oni',
  'stealth_ninja',
  'volt_striker',
  'apex_dragon',
  'chrono_mage',
  'titan_mech',
  'shadow_wolf',
  'pixel_king',
];

/**
 * Calculate gamer level dynamically from total XP:
 * Level = floor(totalXP / 100) + 1
 */
export function calculateLevel(rawXp = 0) {
  const xp = Math.max(0, Number(rawXp) || 0);
  return Math.floor(xp / 100) + 1;
}

/**
 * Dynamically calculate level, rank, next-rank progress, and leaderboard
 * eligibility from total XP. Never stored redundantly in the database.
 */
export function calculateRankInfo(rawXp = 0) {
  const xp = Math.max(0, Number(rawXp) || 0);
  const level = calculateLevel(xp);

  let currentIndex = 0;
  for (let i = RANKS.length - 1; i >= 0; i -= 1) {
    if (xp >= RANKS[i].minXp) {
      currentIndex = i;
      break;
    }
  }

  const currentRank = RANKS[currentIndex];
  const nextRank = RANKS[currentIndex + 1] || null;
  const isEligible = xp >= LEADERBOARD_MIN_XP;

  const xpToNextRank = nextRank ? Math.max(0, nextRank.minXp - xp) : 0;
  const xpToQualify = isEligible ? 0 : Math.max(0, LEADERBOARD_MIN_XP - xp);
  const sessionsToQualify = Math.ceil(xpToQualify / XP_PER_SESSION);

  let progressPercent = 100;
  if (nextRank) {
    const span = nextRank.minXp - currentRank.minXp;
    const earnedInTier = xp - currentRank.minXp;
    progressPercent = span > 0 ? Math.min(100, Math.round((earnedInTier / span) * 100)) : 100;
  }

  return {
    level,
    rank: currentRank.name,
    minXp: currentRank.minXp,
    nextRank: nextRank?.name || null,
    nextRankMinXp: nextRank?.minXp || null,
    xpToNextRank,
    isEligible,
    xpToQualify,
    sessionsToQualify,
    progressPercent,
  };
}
