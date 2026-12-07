import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { customerApi } from '../services/api';
import GamerAvatar, { DEFAULT_AVATAR_ID } from '../components/GamerAvatar';

function getInitials(name) {
  if (!name) return '?';
  return name
    .trim()
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);
}

const RANK_CLASS = {
  Bronze: 'rank-badge--bronze',
  Silver: 'rank-badge--silver',
  Gold: 'rank-badge--gold',
  Platinum: 'rank-badge--platinum',
  Diamond: 'rank-badge--diamond',
  Legend: 'rank-badge--legend',
};

export default function Leaderboard() {
  const navigate = useNavigate();
  const { isCustomerAuthenticated, loading: authLoading, logout } = useAuth();

  const [data, setData] = useState(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchLeaderboard = useCallback(async (targetPage) => {
    setLoading(true);
    setError('');
    try {
      const res = await customerApi.get(`/leaderboard?page=${targetPage}&limit=20`);
      setData(res.data.data);
    } catch (err) {
      setError(err.message || 'Failed to load leaderboard');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authLoading) return;
    if (!isCustomerAuthenticated) {
      navigate('/login?mode=customer', { replace: true });
      return;
    }
    fetchLeaderboard(page);
  }, [authLoading, isCustomerAuthenticated, navigate, page, fetchLeaderboard]);

  if (authLoading || (loading && !data)) {
    return (
      <div className="lb-loader">
        <div className="spinner" />
      </div>
    );
  }

  const podium = data?.podium || [];
  const entries = data?.entries || [];
  const my = data?.myRanking || null;
  const pagination = data?.pagination || { page: 1, totalQualified: 0, totalPages: 1 };
  const ranks = data?.config?.ranks || [];
  const minLeaderboardXp = data?.config?.minLeaderboardXp ?? 1000;
  const xpPerSession = data?.config?.xpPerSession ?? 100;
  const minSessionMinutes = data?.config?.minSessionMinutes ?? 30;

  // Arrange podium slots: #2 (left), #1 (center), #3 (right)
  const first = podium.find((p) => p.position === 1) || null;
  const second = podium.find((p) => p.position === 2) || null;
  const third = podium.find((p) => p.position === 3) || null;
  const podiumSlots = [
    second && { ...second, tier: 'silver' },
    first && { ...first, tier: 'gold' },
    third && { ...third, tier: 'bronze' },
  ].filter(Boolean);

  return (
    <div className="lb-page">
      {/* ── Topbar ── */}
      <header className="customer-topbar">
        <div className="customer-topbar-left">
          <button className="btn btn-ghost btn-sm" onClick={() => navigate('/')}>
            🎮 Gaming Hub
          </button>
        </div>
        <div className="customer-topbar-actions">
          <button className="btn btn-ghost btn-sm" onClick={() => navigate('/me')}>
            My Dashboard
          </button>
          <button
            className="btn btn-ghost btn-sm"
            onClick={() => {
              logout('customer');
              navigate('/');
            }}
          >
            Sign Out
          </button>
        </div>
      </header>

      <main className="lb-container">
        {error && (
          <div className="form-error" style={{ marginBottom: 'var(--space-6)' }}>
            {error}
          </div>
        )}

        {/* ── Header ── */}
        <section className="lb-header">
          <div className="lb-header-title-row">
            <div className="lb-trophy-wrap" aria-hidden="true">🏆</div>
            <div>
              <span className="lb-eyebrow">All-Time Rankings</span>
              <h1 className="lb-title">Global Leaderboard</h1>
            </div>
          </div>
          <div className="lb-header-meta">
            <div className="lb-qualified-pill">
              <span className="lb-qualified-count">{pagination.totalQualified}</span>
              <span className="lb-qualified-label">
                Qualified Gamer{pagination.totalQualified === 1 ? '' : 's'}
              </span>
            </div>
          </div>
        </section>

        {/* ── Your Ranking Section ── */}
        {my && (
          <section className={`lb-my-card ${my.isEligible ? 'lb-my-card--unlocked' : 'lb-my-card--locked'}`}>
            <div className="lb-my-top">
              <div className="lb-my-identity">
                <GamerAvatar avatarId={my.avatar || DEFAULT_AVATAR_ID} size={52} />
                <div>
                  <div className="lb-my-kicker">Your Global Ranking • Level {my.level || 1}</div>
                  <div className="lb-my-name-row">
                    <span className="lb-my-name">{my.displayName}</span>
                    <span className={`rank-badge ${RANK_CLASS[my.rank] || 'rank-badge--bronze'}`}>
                      {my.rank}
                    </span>
                  </div>
                </div>
              </div>

              <div className="lb-my-stats">
                {my.isEligible ? (
                  <div className="lb-my-stat">
                    <span className="lb-my-stat-label">Position</span>
                    <span className="lb-my-stat-value lb-my-stat-value--accent">#{my.position}</span>
                  </div>
                ) : (
                  <div className="lb-my-stat">
                    <span className="lb-my-stat-label">Status</span>
                    <span className="lb-locked-pill">🔒 Locked</span>
                  </div>
                )}
                <div className="lb-my-stat">
                  <span className="lb-my-stat-label">Total XP</span>
                  <span className="lb-my-stat-value">{my.xp.toLocaleString()} XP</span>
                </div>
              </div>
            </div>

            {my.isEligible ? (
              <div className="lb-progress-block">
                <div className="lb-progress-labels">
                  <span>
                    {my.nextRank
                      ? `${my.xpToNextRank.toLocaleString()} XP to reach ${my.nextRank}`
                      : 'Maximum rank achieved — Legend'}
                  </span>
                  <span>{my.progressPercent}%</span>
                </div>
                <div className="lb-progress-track">
                  <div className="lb-progress-fill" style={{ width: `${my.progressPercent}%` }} />
                </div>
              </div>
            ) : (
              <div className="lb-progress-block">
                <div className="lb-progress-labels">
                  <span>
                    Complete {my.sessionsToQualify} more eligible gaming{' '}
                    {my.sessionsToQualify === 1 ? 'session' : 'sessions'} to unlock your global ranking.
                  </span>
                  <span>
                    {my.xp.toLocaleString()} / {minLeaderboardXp.toLocaleString()} XP
                  </span>
                </div>
                <div className="lb-progress-track">
                  <div className="lb-progress-fill" style={{ width: `${my.progressPercent}%` }} />
                </div>
                <div className="lb-progress-hint">
                  {my.xpToQualify.toLocaleString()} XP required to qualify • +{xpPerSession} XP per settled {minSessionMinutes}+ min session
                </div>
              </div>
            )}
          </section>
        )}

        {/* ── Empty State or Podium + List ── */}
        {pagination.totalQualified === 0 ? (
          <section className="lb-empty">
            <div className="lb-empty-icon">🏆</div>
            <h2>No Qualified Gamers Yet</h2>
            <p>
              Reach <strong>{minLeaderboardXp.toLocaleString()} XP</strong> by completing settled gaming
              sessions of {minSessionMinutes}+ minutes across any Gaming Hub café to claim the #1 spot.
            </p>
            <button className="btn btn-primary" onClick={() => navigate('/')}>
              Find a Gaming Café
            </button>
          </section>
        ) : (
          <>
            {/* ── Top Three Podium ── */}
            {podiumSlots.length > 0 && (
              <section className="lb-podium-section" aria-label="Top Three Podium">
                <div className={`lb-podium lb-podium--count-${podiumSlots.length}`}>
                  {podiumSlots.map((player) => (
                    <div
                      key={player.userId}
                      className={`lb-podium-card lb-podium-card--${player.tier} ${
                        player.isCurrentUser ? 'lb-podium-card--me' : ''
                      }`}
                    >
                      {player.position === 1 && (
                        <div className="lb-crown" title="1st Place">👑</div>
                      )}
                      <div className="lb-podium-pos">#{player.position}</div>
                      <GamerAvatar
                        avatarId={player.avatar || DEFAULT_AVATAR_ID}
                        size={player.position === 1 ? 64 : 52}
                      />
                      <div className="lb-podium-name">
                        {player.displayName}
                        {player.isCurrentUser && <span className="lb-you-tag">You</span>}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', justifyContent: 'center' }}>
                        <span className={`rank-badge ${RANK_CLASS[player.rank] || 'rank-badge--silver'}`}>
                          {player.rank}
                        </span>
                        <span className="badge badge-type">LVL {player.level || 1}</span>
                      </div>
                      <div className="lb-podium-xp">{player.xp.toLocaleString()} XP</div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* ── Ranking List ── */}
            <section className="lb-list-section" aria-label="Rankings">
              <div className="lb-list-header">
                <h2>Rankings</h2>
                <span className="lb-list-sub">
                  Minimum {minLeaderboardXp.toLocaleString()} XP to qualify
                </span>
              </div>

              <div className="lb-list">
                {entries.map((entry) => (
                  <div
                    key={entry.userId}
                    className={`lb-row ${entry.isCurrentUser ? 'lb-row--me' : ''}`}
                  >
                    <div className="lb-row-pos">#{entry.position}</div>
                    <GamerAvatar avatarId={entry.avatar || DEFAULT_AVATAR_ID} size={36} className="lb-row-avatar" />
                    <div className="lb-row-player">
                      <span className="lb-row-name">{entry.displayName}</span>
                      <span className="badge badge-type">LVL {entry.level || 1}</span>
                      {entry.isCurrentUser && <span className="lb-you-tag">You</span>}
                    </div>
                    <div className="lb-row-rank">
                      <span className={`rank-badge ${RANK_CLASS[entry.rank] || 'rank-badge--silver'}`}>
                        {entry.rank}
                      </span>
                    </div>
                    <div className="lb-row-xp">{entry.xp.toLocaleString()} XP</div>
                  </div>
                ))}
              </div>

              {pagination.totalPages > 1 && (
                <div className="lb-pagination">
                  <button
                    className="btn btn-ghost btn-sm"
                    disabled={page <= 1 || loading}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    ← Previous
                  </button>
                  <span className="lb-pagination-info">
                    Page {pagination.page} of {pagination.totalPages}
                  </span>
                  <button
                    className="btn btn-ghost btn-sm"
                    disabled={page >= pagination.totalPages || loading}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Next →
                  </button>
                </div>
              )}
            </section>
          </>
        )}

        {/* ── Rank Tiers Info ── */}
        {ranks.length > 0 && (
          <section className="lb-tiers">
            <div className="lb-tiers-title">Rank Tiers</div>
            <div className="lb-tiers-grid">
              {ranks.map((r) => (
                <div
                  key={r.name}
                  className={`lb-tier-item ${my?.rank === r.name ? 'lb-tier-item--active' : ''}`}
                >
                  <span className={`rank-badge ${RANK_CLASS[r.name] || 'rank-badge--bronze'}`}>
                    {r.name}
                  </span>
                  <span className="lb-tier-xp">{r.minXp.toLocaleString()}+ XP</span>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
