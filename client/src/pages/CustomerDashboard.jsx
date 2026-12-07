import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { customerApi } from '../services/api';
import GamerAvatar, { DEFAULT_AVATAR_ID } from '../components/GamerAvatar';
import EditProfileModal from '../components/EditProfileModal';

function fmt(minutes) {
  if (minutes == null) return '—';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function fmtDate(d) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

const RANK_CLASS = {
  Bronze: 'rank-badge--bronze',
  Silver: 'rank-badge--silver',
  Gold: 'rank-badge--gold',
  Platinum: 'rank-badge--platinum',
  Diamond: 'rank-badge--diamond',
  Legend: 'rank-badge--legend',
};

function StatIcon({ type }) {
  const props = { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' };
  switch (type) {
    case 'sessions':
      return <svg {...props}><rect x="2" y="6" width="20" height="12" rx="4" /><path d="M6 12h4M8 10v4M15 11h.01M18 13h.01" /></svg>;
    case 'hours':
      return <svg {...props}><circle cx="12" cy="12" r="9" /><polyline points="12 7 12 12 15 14" /></svg>;
    case 'cafes':
      return <svg {...props}><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" /><circle cx="12" cy="10" r="3" /></svg>;
    case 'spent':
      return <svg {...props}><path d="M6 3h12M6 8h12M6 13l8.5 8M6 13h3a4 4 0 0 0 0-8" /></svg>;
    case 'rank':
      return <svg {...props}><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6M18 9h1.5a2.5 2.5 0 0 0 0-5H18M4 22h16M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22M18 2H6v7a6 6 0 0 0 12 0V2Z" /></svg>;
    case 'points':
    default:
      return <svg {...props}><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" /></svg>;
  }
}

export default function CustomerDashboard() {
  const navigate = useNavigate();
  const { customerUser, isCustomerAuthenticated, loading: authLoading, logout, updateCustomerProfile } = useAuth();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('history'); // history | rewards
  const [editingProfile, setEditingProfile] = useState(false);

  const fetchDashboard = useCallback(() => {
    return customerApi
      .get('/rewards/dashboard')
      .then((res) => setData(res.data.data))
      .catch((err) => setError(err.message));
  }, []);

  useEffect(() => {
    if (authLoading) return;
    if (!isCustomerAuthenticated) {
      navigate('/login?mode=customer', { replace: true });
      return;
    }
    fetchDashboard().finally(() => setLoading(false));
  }, [authLoading, isCustomerAuthenticated, navigate, fetchDashboard]);

  if (authLoading || loading) {
    return (
      <div className="lb-loader">
        <div className="spinner" />
      </div>
    );
  }

  const { stats, profile, balances = [], history, rewards } = data || {
    stats: {},
    profile: null,
    balances: [],
    history: [],
    rewards: [],
  };

  const activeUser = profile || customerUser || {};
  const rankInfo = stats.rankInfo || {
    level: 1,
    rank: 'Bronze',
    nextRank: 'Silver',
    xpToNextRank: 1000,
    isEligible: false,
    progressPercent: 0,
  };
  const xp = stats.xp ?? activeUser.xp ?? 0;
  const totalHours = stats.totalMinutes ? (stats.totalMinutes / 60).toFixed(1) : '0';

  // Circular progression wheel math
  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  const progressPct = Math.min(100, Math.max(0, rankInfo.progressPercent || 0));
  const strokeOffset = circumference * (1 - progressPct / 100);

  return (
    <div className="lb-page">
      {/* ── Topbar ── */}
      <header className="customer-topbar">
        <div className="customer-topbar-left">
          <button className="btn btn-ghost btn-sm" onClick={() => navigate('/')}>
            Gaming Hub
          </button>
        </div>
        <div className="customer-topbar-actions">
          <button className="btn btn-ghost btn-sm" onClick={() => navigate('/rewards')}>
            Reward Store
          </button>
          <button className="btn btn-primary btn-sm" onClick={() => navigate('/leaderboard')}>
            Leaderboard
          </button>
          <span className="customer-topbar-email">{activeUser.email}</span>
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

      <div className="gp-container">
        {error && (
          <div className="form-error" style={{ marginBottom: 'var(--space-6)' }}>
            {error}
          </div>
        )}

        {/* ── Gamer Profile Card + Circular XP Progression Wheel ── */}
        <section className="gp-profile-card">
          <div className="gp-profile-main">
            {/* Circular XP Progression Wheel */}
            <div className="gp-wheel-wrap">
              <svg className="gp-wheel-svg" width="132" height="132" viewBox="0 0 132 132">
                <defs>
                  <linearGradient id="xpWheelGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#fb923c" />
                    <stop offset="50%" stopColor="#f97316" />
                    <stop offset="100%" stopColor="#ea580c" />
                  </linearGradient>
                </defs>
                <circle
                  cx="66"
                  cy="66"
                  r={radius}
                  fill="none"
                  stroke="rgba(255,255,255,0.08)"
                  strokeWidth="7"
                />
                <circle
                  cx="66"
                  cy="66"
                  r={radius}
                  fill="none"
                  stroke="url(#xpWheelGrad)"
                  strokeWidth="7"
                  strokeDasharray={circumference}
                  strokeDashoffset={strokeOffset}
                  strokeLinecap="round"
                  transform="rotate(-90 66 66)"
                  style={{ transition: 'stroke-dashoffset 0.45s ease' }}
                />
              </svg>
              <div className="gp-wheel-avatar">
                <GamerAvatar avatarId={activeUser.avatar || DEFAULT_AVATAR_ID} size={94} />
              </div>
              <div className="gp-level-pill">LVL {rankInfo.level}</div>
            </div>

            {/* Identity + Bio + Tags */}
            <div className="gp-identity">
              <div className="gp-identity-top">
                <div>
                  <div className="gp-name-row">
                    <h1 className="gp-display-name">
                      {activeUser.username ? `@${activeUser.username}` : activeUser.name}
                    </h1>
                    <span className={`rank-badge ${RANK_CLASS[rankInfo.rank] || 'rank-badge--bronze'}`}>
                      {rankInfo.rank}
                    </span>
                    {stats.globalRank ? (
                      <button
                        type="button"
                        className="gp-rank-pos-pill"
                        onClick={() => navigate('/leaderboard')}
                      >
                        Global #{stats.globalRank}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="gp-rank-pos-pill gp-rank-pos-pill--locked"
                        onClick={() => navigate('/leaderboard')}
                      >
                        Unranked
                      </button>
                    )}
                  </div>
                  <div className="gp-sub-identity">
                    {activeUser.username && <span>{activeUser.name} • </span>}
                    <span>Member since {fmtDate(activeUser.createdAt)}</span>
                  </div>
                </div>

                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setEditingProfile(true)}
                >
                  Edit Profile
                </button>
              </div>

              <p className={`gp-bio ${!activeUser.bio ? 'gp-bio--empty' : ''}`}>
                {activeUser.bio || 'No bio added yet. Customise your gamer profile to share what you play.'}
              </p>

              {activeUser.favouriteGames?.length > 0 && (
                <div className="gp-tags-row">
                  {activeUser.favouriteGames.map((game) => (
                    <span key={game} className="gp-game-tag">
                      {game}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* XP Progression Bar Footer */}
          <div className="gp-xp-footer">
            <div className="gp-xp-meta">
              <span>
                <strong style={{ color: 'var(--color-text-primary)' }}>Level {rankInfo.level}</strong> •{' '}
                <strong style={{ color: 'var(--color-accent-light)' }}>{xp.toLocaleString()} XP</strong>
              </span>
              <span>
                {rankInfo.nextRank
                  ? `${rankInfo.xpToNextRank.toLocaleString()} XP to ${rankInfo.nextRank} (${progressPct}%)`
                  : 'Legend Rank — Maximum Tier Reached (100%)'}
              </span>
            </div>
            <div className="lb-progress-track">
              <div className="lb-progress-fill" style={{ width: `${progressPct}%` }} />
            </div>
          </div>
        </section>

        {/* ── Gamer Statistics Grid ── */}
        <section className="gp-stats-grid" aria-label="Gamer Statistics">
          {[
            { icon: 'sessions', label: 'Sessions Played', value: stats.totalSessions ?? 0 },
            { icon: 'hours', label: 'Gaming Hours', value: `${totalHours}h` },
            { icon: 'cafes', label: 'Cafés Visited', value: stats.cafesVisited ?? 0 },
            { icon: 'spent', label: 'Total Spent', value: `₹${Number(stats.totalSpent || 0).toFixed(0)}` },
            {
              icon: 'rank',
              label: 'Global Position',
              value: stats.globalRank ? `#${stats.globalRank}` : 'Unranked',
              onClick: () => navigate('/leaderboard'),
            },
            {
              icon: 'points',
              label: 'Reward Points',
              value: `${(stats.totalPoints ?? 0).toLocaleString()} pts`,
              onClick: () => navigate('/rewards'),
            },
          ].map((s) => (
            <div
              key={s.label}
              className={`gp-stat-card ${s.onClick ? 'gp-stat-card--link' : ''}`}
              onClick={s.onClick}
            >
              <div className="gp-stat-icon">
                <StatIcon type={s.icon} />
              </div>
              <div className="gp-stat-body">
                <div className="gp-stat-value">{s.value}</div>
                <div className="gp-stat-label">{s.label}</div>
              </div>
            </div>
          ))}
        </section>

        {/* ── Tabs ── */}
        <div className="tab-group" style={{ marginBottom: 'var(--space-6)' }}>
          <button
            className={`tab-btn ${tab === 'history' ? 'tab-active' : ''}`}
            onClick={() => setTab('history')}
          >
            Gaming History
          </button>
          <button
            className={`tab-btn ${tab === 'rewards' ? 'tab-active' : ''}`}
            onClick={() => setTab('rewards')}
          >
            Reward Points{' '}
            {stats.totalPoints > 0 && (
              <span className="badge badge-accent" style={{ marginLeft: 'var(--space-2)' }}>
                {stats.totalPoints}
              </span>
            )}
          </button>
        </div>

        {/* ── Gaming History ── */}
        {tab === 'history' && (
          history.length === 0 ? (
            <div className="page-section-empty">
              <p>No gaming sessions yet. Visit a café to start playing!</p>
              <button className="btn btn-primary" onClick={() => navigate('/')}>
                Browse Cafés
              </button>
            </div>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Café</th>
                    <th>Date</th>
                    <th>Duration</th>
                    <th>Controllers</th>
                    <th>Amount Paid</th>
                    <th>Points</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((h, i) => (
                    <tr key={h.paymentId}>
                      <td style={{ color: 'var(--color-text-muted)' }}>{i + 1}</td>
                      <td className="td-bold">{h.cafe?.name || '—'}</td>
                      <td>{fmtDate(h.date)}</td>
                      <td>{fmt(h.durationMinutes)}</td>
                      <td>{h.controllers ?? '—'}</td>
                      <td className="td-bold">
                        ₹{typeof h.amountPaid === 'number' ? h.amountPaid.toFixed(2) : h.amountPaid}
                        {h.discountAmount > 0 && (
                          <div className="td-muted">
                            Saved ₹{Number(h.discountAmount).toFixed(2)} ({h.appliedRewardTitle || 'Coupon'})
                          </div>
                        )}
                      </td>
                      <td>
                        {h.pointsEarned > 0 ? (
                          <span className="badge badge-accent">+{h.pointsEarned} pts</span>
                        ) : (
                          <span style={{ color: 'var(--color-text-muted)' }}>—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}

        {/* ── Reward Points ── */}
        {tab === 'rewards' && (
          <>
            <div className="gp-rewards-banner">
              <div>
                <div style={{ fontSize: 'var(--font-size-2xl)', fontWeight: 'var(--font-weight-bold)', color: 'var(--color-accent)' }}>
                  {stats.totalPoints ?? 0} Points
                </div>
                <div style={{ fontSize: 'var(--font-size-sm)', color: 'var(--color-text-secondary)' }}>
                  Total redeemable points across cafés (café-specific balances)
                </div>
              </div>
              <button className="btn btn-primary btn-sm" onClick={() => navigate('/rewards')}>
                Open Reward Store & My Coupons →
              </button>
            </div>

            {balances.length > 0 && (
              <div className="rw-wallet-grid" style={{ marginBottom: 'var(--space-6)' }}>
                {balances.map((b) => (
                  <div
                    key={b._id}
                    className="rw-wallet-card"
                    style={{ cursor: 'pointer' }}
                    onClick={() => navigate('/rewards')}
                  >
                    <div className="rw-wallet-cafe">{b.cafe?.name || 'Café'}</div>
                    <div className="rw-wallet-pts">{b.balance} pts</div>
                    <div className="rw-wallet-sub">Redeem at {b.cafe?.name} →</div>
                  </div>
                ))}
              </div>
            )}

            {rewards.length === 0 ? (
              <div className="page-section-empty">
                <p>No reward points yet. Complete sessions to earn points!</p>
              </div>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Café</th>
                      <th>Points</th>
                      <th>Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rewards.map((r, i) => (
                      <tr key={r._id}>
                        <td style={{ color: 'var(--color-text-muted)' }}>{i + 1}</td>
                        <td className="td-bold">{r.cafe?.name || '—'}</td>
                        <td>
                          <span className="badge badge-accent">+{r.points} pts</span>
                        </td>
                        <td>{fmtDate(r.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>

      {editingProfile && (
        <EditProfileModal
          user={activeUser}
          onClose={() => setEditingProfile(false)}
          onSaved={async (updatedUser) => {
            updateCustomerProfile(updatedUser);
            setEditingProfile(false);
            await fetchDashboard();
          }}
        />
      )}
    </div>
  );
}
